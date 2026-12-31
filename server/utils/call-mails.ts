import type { CallNoticeKind, CallParty, DiscoveryCall } from '../../prisma/generated/client'
import { mails } from './mail-texts'
import type { Lead } from '../../shared/utils/calls'
import { describeEvent, listCalendarBlocks } from './calendar-mail'
import { formatMoment, formatTime, getZoneCity } from '../../shared/utils/zones'
import type { Mail } from './mail'
import { buildMail, fill, hello } from './mail-templates'
import type { MailBlock } from './mail-templates'

interface Doula { email: string, firstName: string, timezone: string }

export interface CallMail {
  kind: CallNoticeKind
  party: CallParty
  note: string | null
  lead: Lead | null
  /** Heure annoncée : celle de l'appel, ou l'ancienne pour une doula qui ne l'a plus. */
  forStart: Date
  call: DiscoveryCall & { doula: Doula }
  /** La doula qui lit ce message, si c'est une doula. */
  reader: Doula
  siteUrl: string
}

/** Chacune lit l'heure de son propre fuseau. L'objet ne parle ni de grossesse, ni de bébé, ni de doula. */
export function buildCallMail(mail: CallMail): Mail {
  return mail.party === 'GUEST' ? buildGuestMail(mail) : buildDoulaMail(mail)
}

const moment = (date: Date, zone: string) => ({ when: formatMoment(date.getTime(), zone), time: formatTime(date.getTime(), zone), city: getZoneCity(zone) })

const getMinutes = ({ startsAt, endsAt }: DiscoveryCall) => String(Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000))

function buildGuestMail({ kind, note, lead, call, siteUrl }: CallMail): Mail {
  const t = mails.call
  if (kind === 'HANDED_OVER' || kind === 'EXISTING' || kind === 'SOON') throw new Error('Pas un e-mail pour elle')
  const at = { ...moment(call.startsAt, call.timezone), doula: call.doula.firstName, n: getMinutes(call) }, isVideo = call.channel === 'VIDEO'
  const page = `${siteUrl}/espace/rendez-vous/appel`, room = `${siteUrl}/espace/appel/${call.id}`, again: MailBlock = { link: `${siteUrl}/reserver`, button: t.againButton }
  const blocks: MailBlock[] = [hello(call.firstName), fill(t.text[kind], at)]
  if (kind === 'MISSED') return buildMail(call.email, t.subject[kind], [...blocks, t.missed, again])
  // Le mot de la doula, et rien d'autre : l'étiquette « pas adapté » n'est écrite nulle part
  if (kind === 'FOLLOW_UP') {
    if (note) blocks.push({ note })
    if (lead) blocks.push(t.lead[lead], { link: `${siteUrl}${lead === 'ARTICLES' ? '/articles' : '/doulas'}`, button: t.leadButton[lead] })
    return buildMail(call.email, t.subject[kind], blocks)
  }
  const event = describeEvent(call, isVideo ? room : undefined)
  if (kind === 'CANCELLED') {
    if (note) blocks.push(fill(t.note, at), { note })
    blocks.push(mails.calendar.removed, t.removeEvent, again)
    return { ...buildMail(call.email, fill(t.subject[kind], at), blocks), calendar: { method: 'CANCEL', event } }
  }
  const isReminder = kind === 'DAY_BEFORE' || kind === 'HOUR_BEFORE'
  blocks.push(fill(t.zone, at))
  if (kind !== 'REASSIGNED') blocks.push(fill(t.with, at))
  blocks.push(isVideo ? t.video : fill(t.phone, { ...at, phone: call.phone! }))
  blocks.push(isReminder && isVideo ? { link: room, button: t.joinButton } : { link: page, button: t.seeButton })
  // Les ouvrir ne change rien, et demande d'être connectée
  blocks.push(t.manage, { links: [{ link: `${page}?action=deplacer`, label: t.moveButton }, { link: `${page}?action=annuler`, label: t.cancelButton }] })
  if (isReminder) return buildMail(call.email, fill(t.subject[kind], at), blocks)
  if (kind !== 'REASSIGNED') blocks.push(...listCalendarBlocks(kind, event))
  return { ...buildMail(call.email, fill(t.subject[kind], at), blocks), calendar: { method: 'REQUEST', event } }
}

function buildDoulaMail({ kind, call, reader, forStart, siteUrl }: CallMail): Mail {
  const t = mails.callDoula
  const at = { ...moment(forStart, reader.timezone), n: getMinutes(call) }, isVideo = call.channel === 'VIDEO'
  const isGone = kind === 'CANCELLED' || kind === 'HANDED_OVER', isReminder = kind === 'DAY_BEFORE' || kind === 'HOUR_BEFORE'
  const page = `${siteUrl}/doula/agenda/appels`, room = `${siteUrl}/doula/appel/${call.id}`
  const blocks: MailBlock[] = [hello(reader.firstName), fill(t.text[kind as keyof typeof t.text], { ...at, name: call.firstName })]
  if (!isGone) blocks.push(isVideo ? t.video : t.phone)
  if (!isGone && call.timezone !== reader.timezone) blocks.push(fill(t.theirs, moment(forStart, call.timezone)))
  blocks.push(isReminder && isVideo ? { link: room, button: mails.call.joinButton } : { link: isGone ? page : `${page}?appel=${call.id}`, button: t.button })
  const event = describeEvent({ ...call, startsAt: forStart, endsAt: new Date(forStart.getTime() + call.endsAt.getTime() - call.startsAt.getTime()) }, isVideo ? room : undefined)
  // Une doula annule un appel ; seule la mère choisit une autre heure
  if (isReminder) blocks.push({ links: [{ link: `${page}?appel=${call.id}`, label: t.manageButton }] })
  else if (isGone) blocks.push(mails.calendar.removed)
  else if (kind === 'BOOKED' || kind === 'MOVED') blocks.push(...listCalendarBlocks(kind, event))
  const mail = buildMail(reader.email, fill(t.subject[kind as keyof typeof t.subject], at), blocks)
  return isReminder ? mail : { ...mail, calendar: { method: isGone ? 'CANCEL' : 'REQUEST', event } }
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
