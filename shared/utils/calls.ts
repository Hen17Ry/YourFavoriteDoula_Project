import { z } from 'zod'
import { APPOINTMENT_MINUTES } from './agenda'
import { isFirstName } from './first-name'
import { normalizeTimeZone } from './places'

// Zod essaie sinon « new Function » : la CSP le bloque, à raison, et Firefox le note dans la console
if ('window' in globalThis) z.config({ jitless: true })

/** Durée d'un appel découverte. */
export const CALL_MINUTES = 20
/** Durées que l'administrateur peut choisir. Un appel déjà réservé garde la sienne. */
export const CALL_LENGTHS = [15, 20, 30, 45, 60]

export const firstNameSchema = z.string().trim().refine(isFirstName)

/** Avec ou sans indicatif, espaces et tirets permis. Gardé avec ses seuls chiffres. */
export const phoneSchema = z.string().max(30).regex(/^[\d\s().+-]+$/).transform(value => value.replace(/[^\d+]/g, '')).pipe(z.string().regex(/^\+?\d{8,15}$/))

export const zoneSchema = z.string().max(60).transform((value, context) => {
  const zone = normalizeTimeZone(value)
  if (zone) return zone
  context.addIssue('invalid')
  return z.NEVER
})

/** Lien visio de la doula : une vraie adresse https, sans identifiant ni adresse interne. */
export const meetingUrlSchema = z.string().trim().max(300).refine((value) => {
  if (!/^https:\/\/[^\s<>"'\\]+$/i.test(value) || !URL.canParse(value)) return false
  const { username, password, hostname, port } = new URL(value)
  return !username && !password && !port && /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(hostname)
}).transform(value => new URL(value).href)

export interface CalendarEvent { uid: string, startsAt: Date, endsAt: Date, title: string, description: string, url?: string, sequence?: number }

const escapeText = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')
const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d+/g, '')
/** 75 octets au plus par ligne, sans couper une lettre accentuée. */
function fold(line: string): string {
  const lines = ['']
  let size = 0
  for (const letter of line) {
    const bytes = new TextEncoder().encode(letter).length
    if (size + bytes > 73) {
      lines.push('')
      size = 0
    }
    lines[lines.length - 1] += letter
    size += bytes
  }
  return lines.join('\r\n ')
}

/** Fichier calendrier. Un collègue peut voir l'écran : il ne parle ni de grossesse, ni de bébé, ni de doula. */
export function buildCalendar({ uid, startsAt, endsAt, title, description, url, sequence = 0 }: CalendarEvent, now = new Date()): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Appel//FR', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${uid}@appel`, `SEQUENCE:${sequence}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(startsAt)}`, `DTEND:${stamp(endsAt)}`,
    `SUMMARY:${escapeText(title)}`, `DESCRIPTION:${escapeText(description)}`, ...(url ? [`LOCATION:${escapeText(url)}`, `URL:${url}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n')
}

/** Message de la doula quand elle annule. */
export const CALL_NOTE_MAX = 200
/**
 * Ni adresse, ni e-mail : volé, le compte d'une doula ne doit pas servir à envoyer une mère vers un faux site. « 14.30 » reste permis.
 * Le texte est d'abord ramené à sa forme simple : les messageries transforment aussi « piege。fr » ou « ｐｉｅｇｅ．ｆｒ » en lien.
 */
export const callNoteSchema = z.string().max(CALL_NOTE_MAX * 2)
  .transform(note => note.normalize('NFKC').replaceAll('\uFE0F', '').trim())
  .pipe(z.string().max(CALL_NOTE_MAX).regex(/^[^\p{C}\p{M}\p{Default_Ignorable_Code_Point}<>@]*$/u)
    .refine(note => !/\/\/|www|[.\u3002\uFF61\u2024]\s*\/|[.\u3002\uFF61\u2024]\p{L}|\d{1,3}(?:\.\d{1,3}){3}/iu.test(note)))

const minuteSchema = z.number().int().min(0).max(1440)
/** À quoi sert une plage. Une plage réservée aux rendez-vous dure au moins un rendez-vous. */
export const HOURS_PURPOSES = ['BOTH', 'CALLS', 'APPOINTMENTS'] as const
export type HoursPurpose = typeof HOURS_PURPOSES[number]
const purposeSchema = z.enum(HOURS_PURPOSES).default('BOTH')
interface Range { startMinute: number, endMinute: number, purpose: HoursPurpose }
export const isRangeLongEnough = ({ startMinute, endMinute, purpose }: Range) => endMinute - startMinute >= (purpose === 'APPOINTMENTS' ? APPOINTMENT_MINUTES : CALL_MINUTES)

export const weeklyHoursSchema = z.array(z.strictObject({ weekday: z.number().int().min(1).max(7), startMinute: minuteSchema, endMinute: minuteSchema, purpose: purposeSchema }).refine(isRangeLongEnough)).max(42)
  // Deux plages d'un même jour ne se chevauchent pas
  .refine(list => !list.some((a, i) => list.some((b, j) => i < j && a.weekday === b.weekday && a.startMinute < b.endMinute && b.startMinute < a.endMinute)))
export type WeeklyHours = z.output<typeof weeklyHoursSchema>[number]

const daySchema = z.iso.date().refine(day => day >= '2026-01-01' && day <= '2100-01-01')
export const exceptionSchema = z.strictObject({ kind: z.enum(['BLOCKED', 'OPEN']), firstDay: daySchema, lastDay: daySchema, startMinute: minuteSchema, endMinute: minuteSchema, purpose: purposeSchema })
  .refine(isRangeLongEnough)
  .refine(({ kind, purpose }) => kind === 'OPEN' || purpose === 'BOTH')
  .refine(({ firstDay, lastDay }) => lastDay >= firstDay && Date.parse(lastDay) - Date.parse(firstDay) <= 366 * 86_400_000)

/** Mêmes limites que les contraintes de la base. */
export const SETTING_RANGES = { minNoticeHours: [1, 336], openDays: [1, 90], breakMinutes: [0, 120], maxPerDay: [1, 20] } as const
const setting = (name: keyof typeof SETTING_RANGES) => z.number().int().min(SETTING_RANGES[name][0]).max(SETTING_RANGES[name][1])
export const settingsSchema = z.strictObject({
  /** Null : pas encore de lien, donc aucun créneau proposé. */
  meetingUrl: meetingUrlSchema.nullable(), minNoticeHours: setting('minNoticeHours'), openDays: setting('openDays'), breakMinutes: setting('breakMinutes'), maxPerDay: setting('maxPerDay'),
})
export type CalendarSettings = z.output<typeof settingsSchema>
