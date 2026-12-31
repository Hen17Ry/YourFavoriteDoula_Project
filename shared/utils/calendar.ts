/** Arrive dans les pages : pas de Zod ici. */
export interface CalendarEvent { id: string, startsAt: Date, endsAt: Date, title: string, description: string, url?: string, moves: number }
/** Une vraie invitation, envoyée par e-mail : le calendrier la reconnaît et la remplace. */
export interface CalendarInvitation { method: 'REQUEST' | 'CANCEL', organizer: string, attendee: string }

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

/**
 * Fichier calendrier. Le même identifiant partout, dans l'e-mail et dans l'application : une nouvelle heure remplace l'ancienne au
 * lieu d'ajouter un doublon. Un collègue peut voir l'écran : ni nom, ni thème, ni détail. L'adresse demande d'être connectée.
 */
export function buildCalendar({ id, startsAt, endsAt, title, description, url, moves }: CalendarEvent, invitation?: CalendarInvitation, now = new Date()): string {
  const isCancelled = invitation?.method === 'CANCEL'
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agenda//FR', 'CALSCALE:GREGORIAN', `METHOD:${invitation?.method ?? 'PUBLISH'}`, 'BEGIN:VEVENT',
    `UID:${id}@appel`, `SEQUENCE:${moves}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(startsAt)}`, `DTEND:${stamp(endsAt)}`,
    `SUMMARY:${escapeText(title)}`, `DESCRIPTION:${escapeText(description)}`, `STATUS:${isCancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    ...url && !isCancelled ? [`LOCATION:${escapeText(url)}`, `URL:${url}`] : [],
    ...invitation ? [`ORGANIZER:mailto:${invitation.organizer}`, `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:${invitation.attendee}`] : [],
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n')
}

/** Les mêmes informations, dans une page de Google ou d'Outlook que la personne valide elle-même. Rien ne part avant son geste. */
export function getCalendarLinks({ startsAt, endsAt, title, description, url }: CalendarEvent): { google: string, outlook: string } {
  const place: Record<string, string> = url ? { location: url } : {}
  return {
    google: `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${stamp(startsAt)}/${stamp(endsAt)}`, details: description, ...place })}`,
    outlook: `https://outlook.live.com/calendar/0/deeplink/compose?${new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: title, startdt: startsAt.toISOString(), enddt: endsAt.toISOString(), body: description, ...place })}`,
  }
}
