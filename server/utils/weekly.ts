import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { isRefused, isSurelyNotSent } from './call-notices'
import { findCare } from './care'
import { randomToken, sha256 } from './crypto'
import { isLocalSite } from './env'
import type { SealedMail } from './mail'
import { maySend, seal } from './may-send'
import type { Permit } from './may-send'
import { logSecurity } from './security-log'
import { buildWeeklyMail } from './weekly-mails'
import { checkWeekly, getLocalMoment, getStage, isInWindow, isWeeklyReady, MOMENTS } from './weekly-rules'

export interface WeeklySenders {
  mail: (mail: SealedMail) => Promise<void>
  /** Vers tous ses appareils. False : aucun n'a pu la recevoir. */
  push: (userId: string, permit: Permit) => Promise<boolean>
}

/** Celles dont le moment est maintenant, sur leur propre horloge. Un moment manqué n'est jamais rattrapé. */
export async function findDueWeekly(db: PrismaClient, now: Date): Promise<string[]> {
  const waiting = { role: 'MOTHER', journey: { is: { pausedAt: null } }, messagePreference: { is: { choice: { not: 'NONE' } } } } satisfies Prisma.UserWhereInput
  const zones = await db.user.findMany({ where: waiting, distinct: ['timezone'], select: { timezone: true } })
  const ids: string[] = []
  for (const { timezone } of zones) {
    const { weekday, minute, weekOf } = getLocalMoment(now, timezone)
    const moment = (Object.keys(MOMENTS) as (keyof typeof MOMENTS)[]).find(key => isInWindow(minute, key))
    if (!moment) continue
    const rows = await db.messagePreference.findMany({
      where: { user: { ...waiting, timezone }, weekday, moment, choice: { not: 'NONE' }, OR: [{ lastWeekOf: null }, { lastWeekOf: { lt: new Date(`${weekOf}T00:00:00Z`) } }] },
      take: 1000, select: { userId: true },
    })
    ids.push(...rows.map(({ userId }) => userId))
  }
  return ids
}

/**
 * Envoie le message de la semaine, une seule fois. La semaine est réservée en base avant l'envoi : deux processus, un arrêt
 * au milieu ou un Redis vidé n'en font jamais partir deux. Dans le doute, il ne repart pas.
 */
export async function deliverWeekly(db: PrismaClient, userId: string, send: WeeklySenders, siteUrl: string, now = new Date()): Promise<'sent' | 'skipped'> {
  const showDrafts = isLocalSite(siteUrl)
  const plan = await checkWeekly(db, userId, now, { showDrafts })
  if ('refusal' in plan) return 'skipped'
  const { message, weekOf, email, firstName } = plan
  const token = randomToken()
  const before = await db.messagePreference.findUniqueOrThrow({ where: { userId }, select: { lastWeekOf: true, lastSentAt: true } })
  const deliveryId = await db.$transaction(async (tx) => {
    const { count } = await tx.messagePreference.updateMany({ where: { userId, choice: plan.channel, OR: [{ lastWeekOf: null }, { lastWeekOf: { lt: weekOf } }] }, data: { lastWeekOf: weekOf, lastSentAt: now } })
    if (!count) return null
    return (await tx.weeklyMessageDelivery.create({ data: { userId, weeklyMessageId: message?.id, channel: plan.channel, tokenHash: sha256(token), createdAt: now }, select: { id: true } })).id
  }).catch((error: { code?: unknown }) => {
    // Un autre processus vient de réserver le même message
    if (error?.code === 'P2002') return null
    throw error
  })
  if (!deliveryId) return 'skipped'

  const finish = (data: Prisma.WeeklyMessageDeliveryUpdateManyMutationInput) => db.weeklyMessageDelivery.updateMany({ where: { id: deliveryId }, data })
  const to = { userId, email, deliveryId, showDrafts }
  if (plan.channel === 'WEB_PUSH') {
    const permit = await maySend(db, 'weekly', { ...to, push: true }, now)
    if (permit && await send.push(userId, permit)) {
      await finish({ status: 'SENT', sentAt: new Date() })
      return 'sent'
    }
  }
  // L'e-mail, choisi ou en secours : la décision est reprise depuis le début
  const permit = await maySend(db, 'weekly', to, now)
  if (!permit) {
    // La semaine reste prise : une reprise ou un accord redonné ne la rattrape pas
    await db.weeklyMessageDelivery.deleteMany({ where: { id: deliveryId } })
    return 'skipped'
  }
  try {
    await send.mail(seal(buildWeeklyMail({ to: email, firstName, content: message?.content ?? null, token, siteUrl }), permit, siteUrl))
  }
  catch (error) {
    const again = isSurelyNotSent(error) && !isRefused(error)
    logSecurity('email_failed', { userId, reason: again ? 'weekly' : 'weekly uncertain' })
    if (!again) {
      await finish({ status: 'FAILED' })
      return 'skipped'
    }
    await db.$transaction([
      db.weeklyMessageDelivery.deleteMany({ where: { id: deliveryId } }),
      db.messagePreference.updateMany({ where: { userId, lastWeekOf: weekOf }, data: before }),
    ])
    // Sans la cause : elle peut contenir une adresse
    // eslint-disable-next-line preserve-caught-error
    throw new Error('Envoi impossible')
  }
  await finish({ status: 'SENT', sentAt: new Date(), channel: 'EMAIL' })
  return 'sent'
}

/** Arrêt depuis l'e-mail, sans connexion. Un lien inconnu répond pareil : il n'y a alors plus rien à arrêter. */
export async function stopWeekly(db: PrismaClient, token: string): Promise<void> {
  await db.messagePreference.updateMany({ where: { user: { weeklyDeliveries: { some: { tokenHash: sha256(token) } } } }, data: { choice: 'NONE' } })
  await db.pushSubscription.deleteMany({ where: { user: { weeklyDeliveries: { some: { tokenHash: sha256(token) } } } } })
}

export const readWeeklyChoice = (db: PrismaClient, userId: string) => db.messagePreference.findUnique({ where: { userId }, select: { choice: true, weekday: true, moment: true } })
export type WeeklyChoice = NonNullable<Awaited<ReturnType<typeof readWeeklyChoice>>>
export async function saveWeeklyChoice(db: PrismaClient, userId: string, choice: WeeklyChoice): Promise<void> {
  await db.messagePreference.upsert({ where: { userId }, create: { userId, ...choice }, update: choice })
  if (choice.choice !== 'WEB_PUSH') await db.pushSubscription.deleteMany({ where: { userId } })
}

/** Ce que l'accueil montre : le dernier message, pendant sept jours, ou comment le recevoir. Null : rien à dire. */
export async function readWeekly(db: PrismaClient, userId: string, siteUrl: string, now = new Date()) {
  const { timezone, journey, messagePreference, consents } = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { timezone: true, messagePreference: true, journey: true, consents: { where: { type: 'HEALTH_DATA', withdrawnAt: null }, select: { id: true } } },
  })
  if (journey?.pausedAt || messagePreference?.choice === 'NONE' || (await findCare(db, userId, now))?.status !== 'ACTIVE') return null
  const toDay = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null
  const dates = { dueDate: toDay(journey?.dueDate), birthDate: toDay(journey?.birthDate) }
  if (!consents.length || (!dates.dueDate && !dates.birthDate)) return { state: 'date' as const }
  if (!messagePreference) return { state: 'choice' as const }
  if (getStage(dates, getLocalMoment(now, timezone).day).kind !== 'message') return null
  const last = await db.weeklyMessageDelivery.findFirst({
    where: { userId, weeklyMessageId: { not: null }, status: 'SENT', createdAt: { gt: new Date(now.getTime() - 7 * 24 * 60 * 60_000) } }, orderBy: { createdAt: 'desc' },
    select: { weeklyMessage: { select: { translations: { where: { locale: 'FR' } } } } },
  })
  const content = last?.weeklyMessage?.translations[0]
  if (!content || !(isWeeklyReady(content, now) || isLocalSite(siteUrl))) return null
  return { state: 'message' as const, title: content.title, body: content.body, action: content.action, link: content.link, review: isWeeklyReady(content, now) ? { name: content.reviewerName!, at: content.reviewedAt! } : null }
}
