import { createError, getHeader, readRawBody } from 'h3'
import { enforceLimit, getIpMark, orUnavailable } from '../../utils/auth'
import { queueEvent } from '../../utils/call-queue'
import { noteNotification } from '../../utils/payment-events'
import { hasPayments, usePayments } from '../../utils/payments'
import { usePrisma } from '../../utils/prisma'
import { logSecurity } from '../../utils/security-log'

/**
 * Notification du prestataire de paiement. Sans cookie ni origine : sa signature la protège. Elle est notée, puis traitée par
 * le worker : la réponse part tout de suite. Son contenu ne sert qu'à savoir quoi relire chez le prestataire.
 */
export default defineEventHandler(async (event) => {
  // Ventes fermées sur ce site : personne n'a rien à annoncer
  if (!hasPayments()) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  const body = await readRawBody(event) ?? ''
  const provider = usePayments(), notification = provider.verifyNotification(body, getHeader(event, provider.signatureHeader))
  if (!notification) {
    await orUnavailable(() => enforceLimit(event, 'badNotificationByIp'))
    logSecurity('payment_notification_refused', { ip: getIpMark(event) })
    throw createError({ statusCode: 400, statusMessage: 'Bad Request' })
  }
  return orUnavailable(async () => {
    // Un événement qui ne nous concerne pas reçoit la même réponse
    if (notification.subject && await noteNotification(usePrisma(), notification)) queueEvent(event, notification.id)
    return { ok: true }
  })
})
