import type { DayMoment, DeliveryChannel, Prisma, PrismaClient } from '../../prisma/generated/client'
import { addDays, getLocalDay, getLocalMinute, getWeekday } from '../../shared/utils/zones'
import { findCare } from './care'
import { hasDraftText } from './module-text'

const DAY = 24 * 60 * 60_000
/** Début de chaque moment, en minutes locales. Le message part dans les deux heures qui suivent, sinon il ne part pas. */
export const MOMENTS: Record<DayMoment, number> = { MORNING: 9 * 60, NOON: 12 * 60 + 30, EVENING: 18 * 60 }
export const SEND_WINDOW = 120
/** Dernière barrière, même si un moment était mal réglé : rien avant 8 h ni après 21 h. */
const isNight = (minute: number) => minute < 8 * 60 || minute >= 21 * 60
/** Entre deux messages, même si le jour choisi vient de changer. */
const MIN_GAP = 5 * DAY

/** Les semaines à écrire. Avant, après ou entre les deux, rien ne part. La première semaine de grossesse est « À VALIDER ». */
export const WEEKS = { PREGNANCY: { from: 28, to: 40 }, POSTPARTUM: { from: 0, to: 13 } } as const

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
/** Le même jour, trois mois plus tard. Le 30 novembre donne le dernier jour de février. */
export function addMonths(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, last))).toISOString().slice(0, 10)
}

const toDay = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null

export type WeeklyStage = { kind: 'message', stage: 'PREGNANCY' | 'POSTPARTUM', week: number } | { kind: 'passed' } | { kind: 'none' }
/**
 * L'étape d'aujourd'hui. Une date prévue passée ne dit jamais que le bébé est né : elle arrête tout. Seule une date de
 * naissance écrite par la mère ouvre les semaines d'après, pendant trois mois.
 * Convention « À VALIDER par un soignant » : date prévue = 40 semaines, et la semaine compte les semaines finies.
 */
export function getStage({ dueDate, birthDate }: { dueDate: string | null, birthDate: string | null }, today: string): WeeklyStage {
  if (birthDate) return birthDate > today || today >= addMonths(birthDate, 3) ? { kind: 'none' } : { kind: 'message', stage: 'POSTPARTUM', week: Math.floor(daysBetween(birthDate, today) / 7) }
  if (!dueDate) return { kind: 'none' }
  if (today > dueDate) return { kind: 'passed' }
  const week = Math.floor((280 - daysBetween(today, dueDate)) / 7)
  return week >= 1 ? { kind: 'message', stage: 'PREGNANCY', week } : { kind: 'none' }
}

/** Jours montrés sur son chemin : vingt semaines avant la date prévue, trois mois après la naissance. */
const PATH = { before: 140, after: 91 }
/**
 * Son chemin, de la grossesse aux trois mois. Des semaines entières avant la date qu'elle a donnée, ou depuis la naissance : jamais un
 * numéro de semaine de grossesse, que seul un soignant peut valider. Date prévue passée, ou aucune date : rien n'est compté.
 */
export function readPath(journey: { dueDate: Date | null, birthDate: Date | null, pausedAt: Date | null } | null, zone: string, now: Date) {
  if (!journey || journey.pausedAt) return null
  const today = getLocalDay(now.getTime(), zone), due = toDay(journey.dueDate), birth = toDay(journey.birthDate)
  if (birth) {
    const days = daysBetween(birth, today)
    return days < 0 || today >= addMonths(birth, 3) ? null : { stage: 'after' as const, weeks: Math.floor(days / 7), at: 0.5 + Math.min(days / PATH.after, 1) / 2 }
  }
  const left = due ? daysBetween(today, due) : -1
  return left < 0 ? null : { stage: 'before' as const, weeks: Math.round(left / 7), at: 0.5 - Math.min(left / PATH.before, 1) / 2 }
}

/** Jour, semaine et minute sur l'horloge de la mère. */
export function getLocalMoment(now: Date, zone: string) {
  const day = getLocalDay(now.getTime(), zone), weekday = getWeekday(day)
  return { day, weekday, minute: getLocalMinute(now.getTime(), zone), weekOf: addDays(day, 1 - weekday) }
}
export const isInWindow = (minute: number, moment: DayMoment) => !isNight(minute) && minute >= MOMENTS[moment] && minute < MOMENTS[moment] + SEND_WINDOW

const CONTENT = { where: { locale: 'FR' }, select: { title: true, body: true, action: true, link: true, isHealthContent: true, reviewerName: true, reviewedAt: true, publishedAt: true } } as const
export type WeeklyContent = Prisma.WeeklyMessageTranslationGetPayload<typeof CONTENT>
/** Publié, relu et daté. Un texte provisoire ne sort que sur cette machine. */
export const isWeeklyReady = (content: WeeklyContent, now: Date) => Boolean(content.publishedAt && content.publishedAt <= now
  && content.reviewerName?.trim() && content.reviewedAt && content.reviewedAt <= now) && !hasDraftText(content.title, content.body, content.action, content.reviewerName)

export type WeeklyRefusal = 'pause' | 'consent' | 'preference' | 'access' | 'hour' | 'stage' | 'content' | 'already'
export interface WeeklyPlan {
  email: string
  firstName: string
  channel: DeliveryChannel
  weekOf: Date
  /** Null : l'invitation, une seule fois, après la date prévue. */
  message: { id: string, content: WeeklyContent } | null
}

/**
 * Le message de la semaine peut-il partir maintenant, et lequel ? Toutes les conditions, relues en base.
 * `deliveryId` : l'envoi que l'appelant vient de réserver. Il ne compte pas comme « déjà envoyé ».
 */
export async function checkWeekly(db: PrismaClient, userId: string, now: Date, { deliveryId, showDrafts }: { deliveryId?: string, showDrafts: boolean }): Promise<WeeklyPlan | { refusal: WeeklyRefusal }> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      email: true, firstName: true, timezone: true, role: true, messagePreference: true,
      journey: { select: { dueDate: true, birthDate: true, pausedAt: true } },
      consents: { where: { type: 'HEALTH_DATA', withdrawnAt: null }, select: { id: true }, take: 1 },
    },
  })
  if (!user || user.role !== 'MOTHER' || user.journey?.pausedAt) return { refusal: 'pause' }
  if (!user.consents.length || !user.journey) return { refusal: 'consent' }
  const { messagePreference: preference, timezone } = user
  if (!preference || preference.choice === 'NONE') return { refusal: 'preference' }
  if ((await findCare(db, userId, now))?.status !== 'ACTIVE') return { refusal: 'access' }
  const { day, weekday, minute, weekOf } = getLocalMoment(now, timezone)
  if (weekday !== preference.weekday || !isInWindow(minute, preference.moment)) return { refusal: 'hour' }

  const others = { userId, id: { not: deliveryId } }
  if (await db.weeklyMessageDelivery.count({ where: { ...others, createdAt: { gt: new Date(now.getTime() - MIN_GAP) } } })) return { refusal: 'already' }
  // La semaine est déjà prise, et pas par l'envoi en cours
  if (!deliveryId && ((toDay(preference.lastWeekOf) ?? '') >= weekOf || (preference.lastSentAt && now.getTime() - preference.lastSentAt.getTime() < MIN_GAP))) return { refusal: 'already' }

  const plan = { email: user.email, firstName: user.firstName, channel: preference.choice, weekOf: new Date(`${weekOf}T00:00:00Z`) }
  const stage = getStage({ dueDate: toDay(user.journey.dueDate), birthDate: toDay(user.journey.birthDate) }, day)
  if (stage.kind === 'none') return { refusal: 'stage' }
  if (stage.kind === 'passed') return await db.weeklyMessageDelivery.count({ where: { ...others, weeklyMessageId: null } }) ? { refusal: 'already' } : { ...plan, message: null }

  const message = await db.weeklyMessage.findUnique({ where: { stage_week: { stage: stage.stage, week: stage.week } }, select: { id: true, translations: CONTENT } })
  const content = message?.translations[0]
  if (!content || !(isWeeklyReady(content, now) || showDrafts)) return { refusal: 'content' }
  if (await db.weeklyMessageDelivery.count({ where: { ...others, weeklyMessageId: message.id } })) return { refusal: 'already' }
  return { ...plan, message: { id: message.id, content } }
}
