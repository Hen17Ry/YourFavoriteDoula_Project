import type { AgendaNoticeKind } from '../../prisma/generated/client'
import { mails } from './mail-texts'
import { canChange } from '../../shared/utils/agenda'
import { formatMoment, formatTime, getZoneCity } from '../../shared/utils/zones'
import { describeEvent, listCalendarBlocks } from './calendar-mail'
import type { Mail } from './mail'
import { buildMail, fill } from './mail-templates'
import type { MailBlock } from './mail-templates'

export interface AgendaMail { kind: AgendaNoticeKind, to: string, zone: string, event: { id: string, startsAt: Date, endsAt: Date, moves: number }, doula: string, isGroup: boolean, isDoula: boolean, siteUrl: string }

/**
 * Une heure, une durée, et un lien vers son espace. Ni cliente, ni thème, ni lien direct vers la vidéo : quelqu'un d'autre peut lire
 * cet écran. Ouvrir un lien ne change rien : tout se confirme dans l'espace, connectée.
 */
export function buildAgendaMail({ kind, to, zone, event, doula, isGroup, isDoula, siteUrl }: AgendaMail, now = new Date()): Mail {
  const t = mails.agenda, { id, startsAt, endsAt } = event, minutes = Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000)
  const at = { when: formatMoment(startsAt.getTime(), zone), time: formatTime(startsAt.getTime(), zone), city: getZoneCity(zone), doula, n: String(minutes) }
  const agenda = `${siteUrl}${isDoula ? '/doula/agenda' : '/espace/rendez-vous'}`, room = `${siteUrl}${isDoula ? '/doula' : '/espace'}/appel/${id}`
  const text = isGroup ? t.group[kind as keyof typeof t.group] : t.solo[kind as keyof typeof t.solo]
  const blocks: MailBlock[] = [{ title: t.hello }, fill(text, at)]
  if (kind === 'MISSED') return buildMail(to, t.subject.MISSED, [...blocks, t.again, { link: agenda, button: t.againButton }])
  blocks.push(fill(t.zone, at))
  const calendar = describeEvent(event, room)
  if (kind === 'CANCELLED' || kind === 'HANDED_OVER') return { ...buildMail(to, fill(t.subject[kind], at), [...blocks, mails.calendar.removed, { link: agenda, button: t.button }]), calendar: { method: 'CANCEL', event: calendar } }
  if (kind === 'BOOKED' || kind === 'MOVED') {
    blocks.push(fill(isDoula ? t.length : t.with, at), t.join, { link: agenda, button: t.button }, ...listCalendarBlocks(kind, calendar))
    return { ...buildMail(to, fill(t.subject[kind], at), blocks), calendar: { method: 'REQUEST', event: calendar } }
  }
  blocks.push(t.join, { link: room, button: t.joinButton })
  // Une séance de groupe ne se déplace pas pour une seule personne. Un rendez-vous, jusqu'à la veille ; ensuite, elle en parle à sa doula
  if (isGroup) blocks.push({ links: [{ link: agenda, label: t.button }] })
  else if (isDoula || canChange(startsAt, now.getTime())) blocks.push(t.manage, { links: [{ link: `${agenda}?deplacer=${id}`, label: t.moveButton }, { link: `${agenda}?annuler=${id}`, label: t.cancelButton }] })
  else blocks.push(t.late, { links: [{ link: `${siteUrl}/espace/messages`, label: t.writeButton }] })
  return buildMail(to, fill(t.subject[kind as keyof typeof t.subject], at), blocks)
}

/** Un message attend, ou de l'aide est demandée. Ni qui, ni quoi. */
export function buildWaitingMail(kind: 'message' | 'help', { to, isDoula, siteUrl }: { to: string, isDoula: boolean, siteUrl: string }): Mail {
  const t = mails.waiting[kind]
  const path = kind === 'help' ? '/admin' : isDoula ? '/doula/messages' : '/espace/messages'
  return buildMail(to, t.subject, [{ title: mails.agenda.hello }, t.text, { link: `${siteUrl}${path}`, button: t.button }, ...kind === 'message' && !isDoula ? [{ note: mails.waiting.urgent }] : []])
}
