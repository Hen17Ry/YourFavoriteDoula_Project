import { createError } from 'h3'
import { z } from 'zod'
import { inviteSchema } from '../../../../shared/utils/admin'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { getEnv } from '../../../utils/env'
import { readInput } from '../../../utils/input'
import { buildReviewerInvitationMail } from '../../../utils/mail-templates'
import { sendLater } from '../../../utils/notify'
import { usePrisma } from '../../../utils/prisma'
import { inviteReviewer } from '../../../utils/reviewers'
import { logSecurity } from '../../../utils/security-log'

const schema = inviteSchema.extend({ domain: z.enum(['HEALTH', 'LEGAL']) }).strict()

/** Invite un relecteur. Tous les administrateurs l'apprennent par e-mail, et ses approbations attendent un jour. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'inviteByUser', userId)
    const db = usePrisma(), place = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { country: true, timezone: true } })
    const result = await inviteReviewer(db, { ...input, ...place, actorId: userId })
    if (result.status === 'known') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'known' } })
    const { doula: reviewer, token } = result
    sendLater(event, 'invitation', reviewer.id, buildReviewerInvitationMail({ to: reviewer.email, firstName: reviewer.firstName, link: `${getEnv().APP_URL}/invitation?relecture#${token}` }))
    wakeWorker(event)
    logSecurity('reviewer_invited', { userId })
    return { id: reviewer.id }
  })
})
