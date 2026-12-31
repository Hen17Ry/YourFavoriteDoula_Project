import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { getCalendarLinks } from '../../shared/utils/calendar'
import type { CalendarEvent } from '../../shared/utils/calendar'
import type { MailBlock } from './mail-templates'
import { mails } from './mail-texts'

/** Le rendez-vous tel qu'un calendrier le montre : titre neutre, et la page d'appel, qui demande d'être connectée. */
export const describeEvent = ({ id, startsAt, endsAt, moves }: Pick<CalendarEvent, 'id' | 'startsAt' | 'endsAt' | 'moves'>, url?: string): CalendarEvent =>
  ({ id, startsAt, endsAt, moves, url, title: fr.agenda.event, description: url ? fr.agenda.eventText : fr.agenda.eventPhone })

/** L'invitation jointe suffit presque partout. Sinon, deux liens. Après un changement d'heure, ils ajouteraient un doublon : on ne les remet pas. */
export function listCalendarBlocks(kind: 'BOOKED' | 'MOVED', event: CalendarEvent): MailBlock[] {
  const t = mails.calendar
  if (kind === 'MOVED') return [t.moved]
  const { google, outlook } = getCalendarLinks(event)
  return [t.add, { links: [{ link: google, label: t.google }, { link: outlook, label: t.outlook }] }]
}
