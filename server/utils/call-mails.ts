import type { CallNoticeKind, CallParty, DiscoveryCall } from '../../prisma/generated/client'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { mails } from './mail-texts'
import { buildCalendar } from '../../shared/utils/calls'
import { formatMoment, formatTime, getZoneCity } from '../../shared/utils/zones'
import type { Mail } from './mail'
import { buildMail, fill, hello } from './mail-templates'
import type { MailBlock } from './mail-templates'

interface Doula { email: string, firstName: string, timezone: string, calendar: { meetingUrl: string | null } | null }

export interface CallMail {
  kind: CallNoticeKind
  party: CallParty
  note: string | null
  /** Heure annoncée : celle de l'appel, ou l'ancienne pour une doula qui ne l'a plus. */
  forStart: Date
  call: DiscoveryCall & { doula: Doula }
  /** La doula qui lit ce message, si c'est une doula. */
  reader: Doula
  /** Lien personnel de cet e-mail, pour la mère seulement. */
  token?: string
  siteUrl: string
}

/** Chacune lit l'heure de son propre fuseau. L'objet ne parle ni de grossesse, ni de bébé, ni de doula. */
export function buildCallMail(mail: CallMail): Mail {
  return mail.party === 'GUEST' ? buildGuestMail(mail) : buildDoulaMail(mail)
}

const moment = (date: Date, zone: string) => ({ when: formatMoment(date.getTime(), zone), time: formatTime(date.getTime(), zone), city: getZoneCity(zone) })

function buildGuestMail({ kind, note, call, token, siteUrl }: CallMail): Mail {
  const t = mails.call
  if (kind === 'HANDED_OVER') throw new Error('Message pour une doula seulement')
  const at = { ...moment(call.startsAt, call.timezone), doula: call.doula.firstName }
  const url = call.doula.calendar?.meetingUrl ?? undefined
  const blocks: MailBlock[] = [hello(call.firstName), fill(t.text[kind], { ...at, n: String(Math.round((call.endsAt.getTime() - call.startsAt.getTime()) / 60_000)) })]
  if (kind === 'CANCELLED') {
    if (note) blocks.push(fill(t.note, at), { note })
    blocks.push(t.removeEvent, { link: `${siteUrl}/reserver`, button: t.again })
    return buildMail(call.email, fill(t.subject[kind], at), blocks)
  }
  blocks.push(fill(t.zone, at))
  if (kind !== 'REASSIGNED') blocks.push(fill(t.with, at))
  if (call.channel === 'PHONE') blocks.push(fill(t.phone, { ...at, phone: call.phone! }))
  else if (url) blocks.push(t.video, { link: url, button: t.join })
  // Après « # » : le navigateur n'envoie jamais cette partie à un serveur
  blocks.push(t.manage, { link: `${siteUrl}/mon-appel#${token}`, button: t.manageButton }, { note: t.secret })
  if (kind === 'BOOKED' || kind === 'EXISTING') blocks.push(t.notYou)
  const calendar = buildCalendar({
    uid: call.id, startsAt: call.startsAt, endsAt: call.endsAt, title: fr.call.event, sequence: call.moves,
    description: call.channel === 'PHONE' ? fr.call.eventPhone : fr.call.eventVideo, url: call.channel === 'VIDEO' ? url : undefined,
  })
  return { ...buildMail(call.email, fill(t.subject[kind], at), blocks), calendar }
}

function buildDoulaMail({ kind, call, reader, forStart, siteUrl }: CallMail): Mail {
  const t = mails.callDoula
  const at = moment(forStart, reader.timezone)
  const theirs = moment(forStart, call.timezone)
  const isGone = kind === 'CANCELLED' || kind === 'HANDED_OVER'
  const blocks: MailBlock[] = [hello(reader.firstName), fill(t.text[kind as keyof typeof t.text], { ...at, name: call.firstName })]
  if (!isGone) blocks.push(call.channel === 'PHONE' ? t.phone : t.video)
  if (!isGone && call.timezone !== reader.timezone) blocks.push(fill(t.theirs, theirs))
  blocks.push({ link: `${siteUrl}/doula/agenda/appels`, button: t.button })
  return buildMail(reader.email, fill(t.subject[kind as keyof typeof t.subject], at), blocks)
}

/** Le plafond de réservations est atteint : peut-être un robot. */
export function buildLimitMail({ to, firstName, siteUrl, max }: { to: string, firstName: string, siteUrl: string, max: number }): Mail {
  const t = mails.callLimit
  return buildMail(to, t.subject, [hello(firstName), fill(t.text, { n: String(max) }), t.check, t.fake, { link: `${siteUrl}/doula/agenda/appels`, button: mails.callDoula.button }, t.hidden, t.again])
}

/** Un compte supprimé emporte ses appels et ses rendez-vous : la doula apprend seulement que l'heure est libre. */
export function buildFreedMail({ to, firstName, timezone, startsAt, isCall }: { to: string, firstName: string, timezone: string, startsAt: Date, isCall: boolean }): Mail {
  const t = mails.callFreed
  const at = moment(startsAt, timezone)
  return buildMail(to, fill(isCall ? t.subject : t.soloSubject, at), [hello(firstName), fill(isCall ? t.text : t.solo, at)])
}
