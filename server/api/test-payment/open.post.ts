import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { readPage } from '../../utils/payments/simulated'
import { useRedis } from '../../utils/redis'
import { pageIdSchema, requireTestPayment } from '../../utils/test-payment'

const schema = z.strictObject({ id: pageIdSchema })

/** Page de paiement simulée : ce qu'un vrai prestataire montrerait. */
export default defineEventHandler(async (event) => {
  requireTestPayment(event)
  const { id } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'saleLinkByIp')
    const page = await readPage(useRedis(), id)
    if (!page) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    const { status, amountCents, currency, label, saveMethod, cancelUrl, returnUrl, isCard = false } = page
    return { status, amountCents, currency, label, saveMethod, cancelUrl, returnUrl, isCard }
  })
})
