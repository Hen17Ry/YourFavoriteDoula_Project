import { z } from 'zod'
import { CONSENT_VERSIONS } from '../../../shared/utils/consents'
import { saveJourney } from '../../utils/account'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const DAY = 24 * 60 * 60_000
/** Large, contre les fautes de frappe seulement : aucune date plausible n'est refusée. */
const dateBetween = (before: number, after: number) => z.iso.date().refine((value) => {
  const days = (Date.parse(value) - Date.now()) / DAY
  return days >= -before && days <= after
}).nullable()

const schema = z.strictObject({
  dueDate: dateBetween(730, 310),
  birthDate: dateBetween(730, 1),
  /** Version du texte affiché à côté de la case cochée. */
  consent: z.literal(CONSENT_VERSIONS.HEALTH_DATA).optional(),
  /** Le message de la semaine : choisi au même endroit, donc obligatoire avec l'accord. */
  weekly: z.boolean().optional(),
}).refine(({ consent, weekly }) => (consent === undefined) === (weekly === undefined))

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { consent, weekly, ...dates } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (await saveJourney(usePrisma(), userId, dates, Boolean(consent), weekly)) return { ok: true }
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', data: { code: 'consent' } })
  })
})
