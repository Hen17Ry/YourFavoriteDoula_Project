import { randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import { createError, setResponseHeader } from 'h3'
import { z } from 'zod'
import { firstNameSchema, phoneSchema, zoneSchema } from '../../../shared/utils/calls'
import { enforceLimit, enforceSubjectLimit, ensureLoginBrowser, getAuth, getIpMark, orUnavailable } from '../../utils/auth'
import { announceBooked } from '../../utils/call-booked'
import { bookCall, getOpenSlots, holdCall } from '../../utils/calls'
import { askConfirmation } from '../../utils/confirm-address'
import { keyedHash } from '../../utils/crypto'
import { CALL_HOLD_MINUTES } from '../../utils/holds'
import { emailSchema, readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const choice = z.strictObject({
  startsAt: z.iso.datetime({ precision: 3 }),
  /** La doula montrée sur la page. Le serveur revérifie qu'elle est réservable et libre. */
  doulaId: z.uuid(),
  phone: phoneSchema.nullable(),
  timezone: zoneSchema,
})
const visit = choice.extend({
  firstName: firstNameSchema,
  email: emailSchema,
  /** La charte, acceptée en cochant la case : la confirmation ouvre aussi un compte gratuit. */
  terms: z.literal(true),
  /** Champ piège, invisible : seul un robot le remplit. */
  website: z.string().max(500),
})

/** La réponse attend le palier suivant : sa durée ne dit rien de ce qui a été lu ou écrit. Ne pas retirer cette attente. */
const STEP = 300
const waitStep = (start: number) => new Promise(resolve => setTimeout(resolve, STEP - (performance.now() - start) % STEP))

/** Même heure avec une autre doula : proposé, jamais choisi à la place de la mère. */
async function refuse(startsAt: string, code: 'taken' | 'full') {
  const { doulas, slots } = await getOpenSlots(usePrisma(), useRedis())
  const other = slots.find(({ at }) => at === startsAt)?.doulas[0]
  return createError({ statusCode: 409, statusMessage: 'Conflict', data: other === undefined ? { code } : { code: 'other', doula: doulas[other] } })
}

/** Une mère connectée a déjà confirmé son adresse : l'appel existe tout de suite. */
async function book(event: H3Event, userId: string) {
  const { startsAt, doulaId, phone, timezone } = await readInput(event, choice)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const db = usePrisma()
    const { email, firstName } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, firstName: true } })
    const result = await bookCall(db, useRedis(), doulaId, { userId, email, firstName, phone, channel: phone ? 'PHONE' : 'VIDEO', timezone, startsAt: new Date(startsAt) })
    if (result.status === 'existing') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'already' } })
    if (result.status !== 'booked') throw await refuse(startsAt, result.status)
    await announceBooked(event, doulaId, result.count)
    return { status: 'booked' as const, until: null }
  })
}

/**
 * Sans compte, l'heure est seulement gardée : l'appel naît quand l'adresse est confirmée. Rien ici ne regarde si elle a déjà un
 * compte ou un appel. La réponse est donc la même pour tout le monde.
 */
export default defineEventHandler(async (event) => {
  const auth = await getAuth(event)
  if (auth?.stage === 'full' && auth.role === 'MOTHER') return book(event, auth.userId)

  const { website, email, phone, startsAt, doulaId, terms: _, ...data } = await readInput(event, visit)
  const start = performance.now()
  return orUnavailable(async () => {
    await enforceLimit(event, 'callByIp')
    const browser = ensureLoginBrowser(event)
    if (website) {
      logSecurity('call_trap', { ip: getIpMark(event) })
      await waitStep(start)
      return { status: 'held' as const, until: new Date(Date.now() + CALL_HOLD_MINUTES * 60_000) }
    }
    await enforceSubjectLimit(event, 'callByEmail', keyedHash('email', `${getIpMark(event)}:${email}`))
    const result = await holdCall(usePrisma(), useRedis(), {
      id: randomUUID(), doulaId, startsAt: new Date(startsAt), email: keyedHash('email', email), ip: keyedHash('hold', getIpMark(event)), browser: keyedHash('hold', browser),
    })
    if (result.status === 'busy') {
      logSecurity('limit_reached', { ip: getIpMark(event), reason: 'heldByIp' })
      const seconds = Math.max(1, Math.ceil((result.until.getTime() - Date.now()) / 1000))
      setResponseHeader(event, 'Retry-After', seconds)
      throw createError({ statusCode: 429, statusMessage: 'Too Many Requests', data: { code: 'too-many', retryAfter: seconds } })
    }
    if (result.status !== 'held') throw await refuse(startsAt, result.status)
    logSecurity('call_held', { ip: getIpMark(event) })
    await askConfirmation(event, { ...data, email }, { holdId: result.id, doulaId, startsAt, phone })
    await waitStep(start)
    return { status: 'held' as const, until: result.until }
  })
})
