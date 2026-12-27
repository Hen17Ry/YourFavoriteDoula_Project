import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable } from '../../utils/auth'
import { getEnv } from '../../utils/env'
import { readInput } from '../../utils/input'
import { buildNotification, payPage, readPage, SIGNATURE_HEADER } from '../../utils/payments/simulated'
import { useRedis } from '../../utils/redis'
import { pageIdSchema, requireTestPayment } from '../../utils/test-payment'

/** `notice` : comment la notification arrive. `late` : vingt secondes après. `lost` : jamais, la vérification régulière rattrape. */
const schema = z.strictObject({ id: pageIdSchema, notice: z.enum(['now', 'late', 'twice', 'lost']), next: z.enum(['ok', 'refused', 'confirm']) })
const LATE = 20_000

export default defineEventHandler(async (event) => {
  requireTestPayment(event)
  const { id, notice, next } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'saleLinkByIp')
    const page = await readPage(useRedis(), id)
    if (!page || !await payPage(useRedis(), id, { next })) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    const { body, signature } = buildNotification(getEnv().AUTH_KEY, `${page.isCard ? 'card' : 'payment'}:${id}`)
    // Dans ce même processus, sans réseau : la vraie route, sa signature et ses contrôles
    const send = () => useNitroApp().localFetch('/api/payments/notification', { method: 'POST', body, headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: signature } }).catch(() => {})
    if (notice === 'late') setTimeout(send, LATE)
    else if (notice !== 'lost') await send()
    if (notice === 'twice') await send()
    return { returnUrl: page.returnUrl }
  })
})
