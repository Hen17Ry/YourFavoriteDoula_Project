import type { AgendaNoticeKind } from '../../prisma/generated/client'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { formatMoment, formatTime, getZoneCity } from '../../shared/utils/zones'
import type { Mail } from './mail'
import { buildMail, fill } from './mail-templates'
import type { MailBlock } from './mail-templates'

export interface AgendaMail { kind: AgendaNoticeKind, to: string, zone: string, startsAt: Date, isGroup: boolean, isDoula: boolean, siteUrl: string }

/** Une heure, et un lien vers son espace. Aucun nom, aucun lien visio, aucun thème : quelqu'un d'autre peut lire cet écran. */
export function buildAgendaMail({ kind, to, zone, startsAt, isGroup, isDoula, siteUrl }: AgendaMail): Mail {
  const t = mails.agenda
  const at = { when: formatMoment(startsAt.getTime(), zone), time: formatTime(startsAt.getTime(), zone), city: getZoneCity(zone) }
  const blocks: MailBlock[] = [{ title: t.hello }, fill(isGroup ? t.group[kind as keyof typeof t.group] : t.solo[kind], at), fill(t.zone, at)]
  if (kind !== 'CANCELLED') blocks.push(t.join)
  blocks.push({ link: `${siteUrl}${isDoula ? '/doula/rendez-vous' : '/espace/rendez-vous'}`, button: t.button })
  return buildMail(to, fill(t.subject[kind], at), blocks)
}

/** Un message attend, ou de l'aide est demandée. Ni qui, ni quoi. */
export function buildWaitingMail(kind: 'message' | 'help', { to, isDoula, siteUrl }: { to: string, isDoula: boolean, siteUrl: string }): Mail {
  const t = mails.waiting[kind]
  const path = kind === 'help' ? '/admin' : isDoula ? '/doula/messages' : '/espace/messages'
  return buildMail(to, t.subject, [{ title: mails.agenda.hello }, t.text, { link: `${siteUrl}${path}`, button: t.button }, ...kind === 'message' && !isDoula ? [{ note: mails.waiting.urgent }] : []])
}
