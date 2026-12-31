import type { PrismaClient } from '../../prisma/generated/client'
import { planAccountNotices } from './account-notices'
import { MailError } from './mail-provider'
import type { MailEvent } from './mail-provider'
import type { SendType } from './may-send'

const DAY = 24 * 60 * 60_000
/** Une adresse qui refuse reste affichée pendant ce temps, sauf si un e-mail arrive de nouveau ou si l'adresse change. */
const SHOWN = 30 * DAY

/** Note un refus, ou l'efface quand un e-mail arrive de nouveau. Une plainte arrête aussi le message de la semaine. */
export async function applyMailEvent(db: PrismaClient, { id, kind, isPermanent, to, at }: MailEvent): Promise<void> {
  const user = await db.user.findUnique({ where: { email: to }, select: { id: true } })
  if (kind === 'DELIVERED') {
    if (user) await db.mailRefusal.deleteMany({ where: { userId: user.id, at: { lt: at }, kind: { not: 'COMPLAINED' } } })
    return
  }
  await db.$transaction([
    db.mailRefusal.createMany({ data: [{ eventId: id, userId: user?.id, kind, isPermanent, at }], skipDuplicates: true }),
    ...user && kind === 'COMPLAINED' ? [db.messagePreference.updateMany({ where: { userId: user.id }, data: { choice: 'NONE' } })] : [],
  ])
}

export const purgeMailEvents = async (db: PrismaClient, now = new Date()): Promise<void> => {
  await db.mailRefusal.deleteMany({ where: { at: { lt: new Date(now.getTime() - SHOWN) } } })
  await db.mailDay.deleteMany({ where: { day: { lt: new Date(now.getTime() - 400 * DAY) } } })
}

/** Dernier refus de chaque compte, et combien viennent d'une adresse sans compte. L'administrateur connaît déjà ces prénoms. */
export async function listMailRefusals(db: PrismaClient, now = new Date()) {
  const rows = await db.mailRefusal.findMany({ where: { at: { gt: new Date(now.getTime() - SHOWN) } }, orderBy: { at: 'desc' }, take: 200, select: { kind: true, isPermanent: true, at: true, user: { select: { id: true, firstName: true, role: true } } } })
  const people = [...new Map(rows.filter(row => row.user).reverse().map(({ user, ...row }) => [user!.id, { ...row, ...user! }])).values()].reverse()
  return { people, unknown: rows.filter(row => !row.user).length }
}

/** Un code ou un lien attendu maintenant : il part même quand la réserve du jour est entamée. */
const FIRST: SendType[] = ['login', 'signup', 'identity', 'email-change', 'security-notice', 'invitation']
/** Part de la limite où l'administrateur est prévenu, puis où seuls les codes partent encore. */
const WARN = 0.8, RESERVE = 0.9

export interface MailLimits { daily: number, monthly: number }
const toDay = (now: Date) => new Date(now.toISOString().slice(0, 10))

export async function readMailUsage(db: PrismaClient, { daily, monthly }: MailLimits, now = new Date()) {
  const day = toDay(now), month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const today = await db.mailDay.findUnique({ where: { day }, select: { sent: true, alertedAt: true } })
  const { _sum } = await db.mailDay.aggregate({ where: { day: { gte: month } }, _sum: { sent: true } })
  const sent = { today: today?.sent ?? 0, month: _sum.sent ?? 0 }
  // 0 : pas de limite
  const share = Math.max(daily ? sent.today / daily : 0, monthly ? sent.month / monthly : 0)
  return { ...sent, daily, monthly, share, isAlerted: Boolean(today?.alertedAt), isNear: share >= WARN, isHeld: share >= RESERVE }
}

/**
 * Compte un envoi juste avant qu'il parte. Près de la limite, chaque administrateur reçoit un seul e-mail par jour, et les derniers
 * envois sont gardés pour les codes de connexion : les autres attendent, et repartent dès que la limite le permet.
 */
export async function countMail(db: PrismaClient, type: SendType, limits: MailLimits, now = new Date()): Promise<void> {
  const { isHeld, isNear, isAlerted } = await readMailUsage(db, limits, now), day = toDay(now)
  if (isNear && !isAlerted) {
    await db.$transaction(async (tx) => {
      await tx.mailDay.createMany({ data: [{ day }], skipDuplicates: true })
      const { count } = await tx.mailDay.updateMany({ where: { day, alertedAt: null }, data: { alertedAt: now } })
      if (!count) return
      const admins = await tx.user.findMany({ where: { role: 'ADMIN', staffStatus: 'ACTIVE' }, select: { id: true } })
      await planAccountNotices(tx, 'MAIL_LIMIT', admins.map(({ id }) => id), null, now)
    })
  }
  if (isHeld && !FIRST.includes(type) && type !== 'account:MAIL_LIMIT') throw new MailError('EQUOTA', 452)
  await db.mailDay.upsert({ where: { day }, create: { day, sent: 1 }, update: { sent: { increment: 1 } } })
}
