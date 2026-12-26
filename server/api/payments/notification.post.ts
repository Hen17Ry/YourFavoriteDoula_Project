import { createError, getHeader, readRawBody } from 'h3'
import { enforceLimit, getIpMark, orUnavailable } from '../../utils/auth'
import { wakeWorker } from '../../utils/call-queue'
import { receiveNotification } from '../../utils/checkout'
import { hasPayments, usePayments } from '../../utils/payments'
import { SIGNATURE_HEADER } from '../../utils/payments/simulated'
import { usePrisma } from '../../utils/prisma'
import { logSecurity } from '../../utils/security-log'

/**
 * Notification du prestataire de paiement. Sans cookie ni origine : sa signature la protège. Son contenu ne sert qu'à
 * savoir quel paiement relire chez le prestataire.
 */
export default defineEventHandler(async (event) => {
  // Ventes fermées sur ce site : personne n'a rien à annoncer
  if (!hasPayments()) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  const body = await readRawBody(event) ?? ''
  const notification = usePayments().verifyNotification(body, getHeader(event, SIGNATURE_HEADER))
  if (!notification) {
    await orUnavailable(() => enforceLimit(event, 'badNotificationByIp'))
    logSecurity('payment_notification_refused', { ip: getIpMark(event) })
    throw createError({ statusCode: 400, statusMessage: 'Bad Request' })
  }
  return orUnavailable(async () => {
    const result = await receiveNotification(usePrisma(), usePayments(), notification)
    if (result === 'attention') logSecurity('payment_attention', {})
    wakeWorker(event)
    return { ok: true }
  })
})
