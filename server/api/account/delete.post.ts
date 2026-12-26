import { z } from 'zod'
import { DELETE_WORD } from '../../../shared/utils/consents'
import { deleteAccount } from '../../utils/accounts'
import { clearSessionCookie, enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../utils/auth'
import { buildFreedMail } from '../../utils/call-mails'
import { readInput } from '../../utils/input'
import { sendLater } from '../../utils/notify'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ confirmation: z.string().max(40).trim().toLowerCase().pipe(z.literal(DELETE_WORD)) })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'MOTHER')
  await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'deleteByUser', userId)
    const freed = await deleteAccount(usePrisma(), useRedis(), userId)
    for (const { startsAt, doula, isCall } of freed) sendLater(event, 'hour-freed', doula.id, buildFreedMail({ ...doula, to: doula.email, startsAt, isCall }))
    logSecurity('account_deleted', { userId, ip: getIpMark(event) })
    clearSessionCookie(event)
    return { ok: true }
  })
})
