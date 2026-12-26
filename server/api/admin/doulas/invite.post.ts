import { createError } from 'h3'
import { inviteSchema } from '../../../../shared/utils/admin'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { inviteDoula } from '../../../utils/doulas'
import { getEnv } from '../../../utils/env'
import { readInput } from '../../../utils/input'
import { buildInvitationMail } from '../../../utils/mail-templates'
import { sendLater } from '../../../utils/notify'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

/**
 * Invite une doula. L'administrateur, déjà vérifié, apprend si l'adresse a un compte : sans cela, il attendrait une
 * réponse qui ne viendra jamais. La réponse ne dit pas de quel compte il s'agit.
 */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const input = await readInput(event, inviteSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'inviteByUser', userId)
    const db = usePrisma()
    // Provisoires : la doula choisit les siens avant d'être réservable
    const place = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { country: true, timezone: true } })
    const result = await inviteDoula(db, { ...input, ...place, actorId: userId })
    if (result.status === 'known') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'known' } })
    const { doula, token } = result
    // Après « # » : le navigateur n'envoie jamais cette partie à un serveur
    sendLater(event, 'invitation', doula.id, buildInvitationMail({ to: doula.email, firstName: doula.firstName, link: `${getEnv().APP_URL}/invitation#${token}` }))
    logSecurity('doula_invited', { userId })
    return { id: doula.id }
  })
})
