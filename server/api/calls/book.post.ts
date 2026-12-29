import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { z } from 'zod'
import { firstNameSchema, phoneSchema, zoneSchema } from '../../../shared/utils/calls'
import { enforceLimit, enforceSubjectLimit, getAuth, getIpMark, giveBackLimit, orUnavailable } from '../../utils/auth'
import { bookCall, getOpenSlots, MAX_NEW_CALLS } from '../../utils/calls'
import { buildLimitMail } from '../../utils/call-mails'
import { wakeWorker } from '../../utils/call-queue'
import { keyedHash } from '../../utils/crypto'
import { getEnv } from '../../utils/env'
import { emailSchema, readInput } from '../../utils/input'
import { sendLater } from '../../utils/notify'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({
  startsAt: z.iso.datetime({ precision: 3 }),
  /** La doula montrée sur la page. Le serveur revérifie qu'elle est réservable et libre. */
  doulaId: z.uuid(),
  firstName: firstNameSchema,
  email: emailSchema,
  phone: phoneSchema.nullable(),
  timezone: zoneSchema,
  /** Champ piège, invisible : seul un robot le remplit. */
  website: z.string().max(500),
})

/** Écrire un appel prend quelques millisecondes de plus que d'en retrouver un : la réponse attend le palier suivant, pour que sa durée ne dise rien. */
const STEP = 300
const waitStep = (start: number) => new Promise(resolve => setTimeout(resolve, STEP - (performance.now() - start) % STEP))

/** La réponse est la même pour une adresse qui a déjà un appel : c'est l'e-mail qui le dit, à elle seule. */
export default defineEventHandler(async (event) => {
  const { website, email, phone, startsAt, doulaId, ...data } = await readInput(event, schema)
  const start = performance.now()
  return orUnavailable(async () => {
    await enforceLimit(event, 'callByIp')
    const id = randomUUID()
    if (website) {
      logSecurity('call_trap', { ip: getIpMark(event) })
      return { id }
    }
    await enforceSubjectLimit(event, 'callByEmail', keyedHash('email', `${getIpMark(event)}:${email}`))
    // Compté avant : des demandes au même moment ne passent pas entre les deux
    await enforceLimit(event, 'bookedByIp')

    const auth = await getAuth(event)
    const userId = auth?.stage === 'full' && auth.role === 'MOTHER' ? auth.userId : null
    const db = usePrisma()
    const result = await bookCall(db, useRedis(), doulaId, { ...data, id, email, phone, channel: phone ? 'PHONE' : 'VIDEO', userId, startsAt: new Date(startsAt) })
    if (result.status !== 'booked') {
      await giveBackLimit(event, 'bookedByIp')
      // Même heure avec une autre doula : proposé, jamais choisi à la place de la mère
      const { doulas, slots } = await getOpenSlots(db, useRedis())
      const other = slots.find(({ at }) => at === startsAt)?.doulas[0]
      throw createError({ statusCode: 409, statusMessage: 'Conflict', data: other === undefined ? { code: result.status } : { code: 'other', doula: doulas[other] } })
    }
    wakeWorker(event)
    logSecurity('call_booked', { ip: getIpMark(event) })

    // Plafond atteint : la doula le sait, une fois par jour
    if (result.count >= MAX_NEW_CALLS && await useRedis().set(`call-cap:${doulaId}`, '1', 'EX', 86_400, 'NX')) {
      logSecurity('call_cap_reached', { count: result.count })
      const doula = await db.user.findUniqueOrThrow({ where: { id: doulaId }, select: { email: true, firstName: true } })
      sendLater(event, 'call-limit', doulaId, buildLimitMail({ to: doula.email, firstName: doula.firstName, siteUrl: getEnv().APP_URL, max: MAX_NEW_CALLS }))
    }
    await waitStep(start)
    return { id }
  })
})
