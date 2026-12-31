import { z } from 'zod'
import { fromLocal } from './zones'
import { firstNameSchema, meetingUrlSchema, weeklyHoursSchema, zoneSchema } from './calls'

/** Un groupe a toujours six séances, et de 8 à 12 places. */
export const SESSION_COUNT = 6
export const CAPACITY = [8, 12] as const
export const SESSION_MINUTES = [60, 75, 90, 105, 120]

const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{C}<>]*$/u)
export const nameSchema = text(80)

const daySchema = z.iso.date().refine(day => day >= '2026-01-01' && day <= '2100-01-01')
/** Des jours et des heures à l'horloge de l'administrateur : le serveur connaît son fuseau. */
export const sessionsSchema = z.strictObject({
  minutes: z.number().int().refine(value => SESSION_MINUTES.includes(value)),
  dates: z.array(z.strictObject({ day: daySchema, minute: z.number().int().min(0).max(1425) })).length(SESSION_COUNT),
})
export type SessionsInput = z.output<typeof sessionsSchema>

/** Moments exacts, ou null si deux séances se touchent ou ne sont pas dans l'ordre. */
export function getSessionTimes({ minutes, dates }: SessionsInput, zone: string): { startsAt: Date, endsAt: Date }[] | null {
  const times = dates.map(({ day, minute }) => {
    const start = fromLocal(day, minute, zone)
    return { startsAt: new Date(start), endsAt: new Date(start + minutes * 60_000) }
  })
  return times.every((time, index) => !index || time.startsAt >= times[index - 1]!.endsAt) ? times : null
}

export const cohortSchema = z.strictObject({
  name: nameSchema,
  offerId: z.uuid(),
  doulaId: z.uuid(),
  capacity: z.number().int().min(CAPACITY[0]).max(CAPACITY[1]),
  /** Lien externe, en secours seulement. */
  meetingUrl: meetingUrlSchema.nullable(),
  status: z.enum(['DRAFT', 'OPEN', 'CLOSED']),
})

/** Prix en centimes : 0 à 99 999. Une faute de frappe plus haute est refusée. */
export const offerSchema = z.strictObject({
  priceCents: z.number().int().min(0).max(9_999_900),
  includedAppointments: z.number().int().min(0).max(50),
  accessMonths: z.number().int().min(1).max(60),
  isActive: z.boolean(),
})
/** « 149 » ou « 149,50 » devient 14900 ou 14950. Null si ce n'est pas un prix. */
export function parsePrice(value: string): number | null {
  const match = value.trim().replace(/\s/g, '').match(/^(\d{1,5})(?:[.,](\d{1,2}))?$/)
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null
}

export const RETENTION = [30, 3650] as const

/** Dernière étape de l'invitation : tout d'un coup, avec au moins une plage. */
export const setupSchema = z.strictObject({ timezone: zoneSchema, hours: weeklyHoursSchema.min(1), meetingUrl: meetingUrlSchema.nullable() })
export const inviteSchema = z.strictObject({ firstName: firstNameSchema, email: z.string().max(254).trim().toLowerCase().pipe(z.email()) })
