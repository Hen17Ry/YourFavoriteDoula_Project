import { randomInt } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { getEnv } from '../../../utils/env'
import { startEmailChange } from '../../../utils/identity'
import { emailSchema, readInput } from '../../../utils/input'
import { buildEmailChangeMail } from '../../../utils/mail-templates'
import { sendNow } from '../../../utils/notify'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ email: emailSchema })

/** Après la réponse et une attente variable : ni son contenu, ni sa durée ne disent si l'adresse est prise. */
async function deliver(event: H3Event, userId: string, email: string, token: string): Promise<void> {
  try {
    await sleep(randomInt(100, 1000))
    logSecurity('email_change_requested', { userId, ip: getIpMark(event) })
    if (await usePrisma().user.findUnique({ where: { email }, select: { id: true } })) return
    await sendNow('email-change', userId, buildEmailChangeMail({ to: email, link: `${getEnv().APP_URL}/nouvelle-adresse#${token}` }))
  }
  catch {
    logSecurity('email_failed', { userId, reason: 'email_change' })
  }
}

export default defineEventHandler(async (event) => {
  const auth = await requireRecentLogin(event)
  const { email } = await readInput(event, schema)
  if (email === auth.email) throw createError({ statusCode: 400, statusMessage: 'Bad Request', data: { code: 'same' } })
  return orUnavailable(async () => {
    await enforceLimit(event, 'emailChangeByUser', auth.userId)
    const token = await startEmailChange(useRedis(), auth.userId, email)
    event.waitUntil(deliver(event, auth.userId, email, token))
    return { ok: true }
  })
})
