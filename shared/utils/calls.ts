import { z } from 'zod'
import { normalizeTimeZone } from './places'

/** Durée d'un appel découverte. */
export const CALL_MINUTES = 20

/** Ni chiffre, ni point, ni barre : le prénom est recopié dans un e-mail, il ne doit pas pouvoir contenir une adresse. */
export const firstNameSchema = z.string().trim().max(40).regex(/^\p{L}[\p{L}\p{M}'’ -]*$/u)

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
