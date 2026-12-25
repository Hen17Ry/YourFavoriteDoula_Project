import { z } from 'zod'
import { changeEmail } from '../../../utils/account'
import { enforceLimit, getIpMark, orUnavailable, requireUser, writeSession } from '../../../utils/auth'
import { consumeEmailChange } from '../../../utils/identity'
import { readInput } from '../../../utils/input'
import { cancelAllLogins } from '../../../utils/login-requests'
import { notify } from '../../../utils/notify'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'
import { closeAllSessions } from '../../../utils/sessions'
import { getHomePath } from '../../../../shared/utils/paths'

const schema = z.strictObject({ token: z.string().regex(/^[\w-]{43}$/) })

/**
 * Le lien prouve la nouvelle adresse, la session prouve le compte. Sans la session, une faute de frappe
 * donnerait le compte à la personne qui reçoit le message.
 */
export default defineEventHandler(async (event) => {
  const auth = await requireUser(event)
  const { userId, role, expiresAt, loginAt } = auth
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'emailConfirmByUser', userId)
    const email = await consumeEmailChange(useRedis(), userId, token)
    // Adresse prise entre-temps : la même réponse qu'un lien expiré.
    if (!email || !await changeEmail(usePrisma(), userId, email)) {
      throw createError({ statusCode: 410, statusMessage: 'Gone', data: { code: 'expired' } })
    }
    // Un lien de connexion encore valable dans l'ancienne boîte ne doit plus ouvrir ce compte.
    await cancelAllLogins(useRedis(), auth.email)
    await closeAllSessions(useRedis(), userId)
    await writeSession(event, { userId, role, stage: 'full', expiresAt, loginAt })
    logSecurity('email_changed', { userId, ip: getIpMark(event) })
    notify(event, auth, 'emailChanged')
    return { next: `${getHomePath(role)}/compte` }
  })
})
