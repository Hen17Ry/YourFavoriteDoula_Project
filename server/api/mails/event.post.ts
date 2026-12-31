import { createError, getHeader, readRawBody } from 'h3'
import { enforceLimit, getIpMark, orUnavailable } from '../../utils/auth'
import { getEnv } from '../../utils/env'
import { applyMailEvent } from '../../utils/mail-events'
import { verifyMailEvent } from '../../utils/mail-provider'
import { usePrisma } from '../../utils/prisma'
import { logSecurity } from '../../utils/security-log'

/** Annonce du service d'e-mail : une adresse refuse, ou quelqu'un s'est plaint. Sans cookie ni origine : sa signature la protège. */
export default defineEventHandler(async (event) => {
  const secret = getEnv().RESEND_WEBHOOK_SECRET
  if (!secret) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  const fact = verifyMailEvent(await readRawBody(event) ?? '', { id: getHeader(event, 'svix-id'), timestamp: getHeader(event, 'svix-timestamp'), signature: getHeader(event, 'svix-signature') }, secret)
  if (!fact) {
    await orUnavailable(() => enforceLimit(event, 'badNotificationByIp'))
    logSecurity('mail_event_refused', { ip: getIpMark(event) })
    throw createError({ statusCode: 400, statusMessage: 'Bad Request' })
  }
  return orUnavailable(async () => {
    if (fact !== 'other') await applyMailEvent(usePrisma(), fact)
    return { ok: true }
  })
})
