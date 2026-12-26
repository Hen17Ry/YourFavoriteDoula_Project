import { createError } from 'h3'
import type { H3Error } from 'h3'
import type { BookingResult, ChangeResult, MarkResult } from './appointments'

type Refusal = Exclude<BookingResult['status'] | ChangeResult | MarkResult, 'done' | 'unknown'>
/** Le code que l'écran sait expliquer. */
const CODES: Record<Refusal, string> = { taken: 'taken', late: 'late', ended: 'expired', closed: 'expired', suspended: 'suspended', absences: 'absences', none: 'full' }

/** Le rendez-vous d'une autre répond comme un rendez-vous qui n'existe pas. */
export const refuseAgenda = (result: Refusal | 'unknown'): H3Error => result === 'unknown'
  ? createError({ statusCode: 404, statusMessage: 'Not Found' })
  : createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: CODES[result] } })
