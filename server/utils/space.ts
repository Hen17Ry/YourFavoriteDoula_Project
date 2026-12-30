import type { PrismaClient } from '../../prisma/generated/client'
import type { Auth } from './auth'
import { findCare } from './care'
import { listReviews } from './contents/review'
import { countUnread, listThreads } from './messages'
import { isPaused } from './pause'
import { countSales } from './sales'
import { readSettings } from './settings'

/** Le menu : un prénom, et combien de choses attendent. Jamais qui, ni quoi. */
export async function readSpace(db: PrismaClient, { userId, role, firstName }: Pick<Auth, 'userId' | 'role' | 'firstName'>, now = new Date()) {
  const count = {
    MOTHER: () => countUnread(db, userId, now),
    DOULA: async () => (await listThreads(db, userId, now)).filter(({ waiting }) => waiting).length,
    ADMIN: async () => (await countSales(db, now)).todo + await db.helpRequest.count({ where: { closedAt: null } }),
    REVIEWER: async () => (await listReviews(db, userId, now)).todo.length,
  }[role]
  return { firstName, waiting: await count() }
}

export interface GuideStep { key: string, to: string, done: boolean }

/** « Pour commencer » : trois à cinq actions, cochées seulement par ce qui existe vraiment. Null : masqué, ou en pause. */
export async function readGuide(db: PrismaClient, { userId, role }: Pick<Auth, 'userId' | 'role'>, now = new Date()): Promise<GuideStep[] | null> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, guideHiddenAt: true } })
  if (user.guideHiddenAt || (role === 'MOTHER' && await isPaused(db, userId))) return null
  const some = async (count: Promise<number>) => await count > 0
  const steps = async (): Promise<GuideStep[]> => {
    if (role === 'MOTHER') {
      const start = [
        { key: 'account', to: '/espace/compte', done: true },
        { key: 'call', to: '/reserver', done: await some(db.discoveryCall.count({ where: { status: { not: 'CANCELLED' }, OR: [{ userId }, { email: user.email }] } })) || await some(db.enrollment.count({ where: { userId } })) },
        { key: 'dates', to: '/espace/compte?ouvrir=dates', done: await some(db.journey.count({ where: { userId } })) },
      ]
      if (!await findCare(db, userId, now)) return start
      return [
        ...start.slice(1),
        { key: 'notebook', to: '/espace/carnet', done: await some(db.plan.count({ where: { userId } })) || await some(db.medicalVisit.count({ where: { userId } })) },
        { key: 'message', to: '/espace/messages', done: await some(db.message.count({ where: { senderId: userId } })) },
      ]
    }
    if (role === 'DOULA') {
      const calendar = await db.doulaCalendar.findUnique({ where: { doulaId: userId }, select: { meetingUrl: true, _count: { select: { hours: true } } } })
      return [
        { key: 'hours', to: '/doula/agenda/horaires', done: Boolean(calendar?._count.hours) },
        { key: 'link', to: '/doula/agenda/horaires', done: Boolean(calendar?.meetingUrl) },
        { key: 'profile', to: '/doula/profil', done: await some(db.content.count({ where: { kind: 'PROFILE', ownerId: userId, revision: { gt: 0 } } })) },
        { key: 'template', to: '/doula/messages/reponses', done: await some(db.replyTemplate.count({ where: { doulaId: userId, kind: 'NORMAL' } })) },
      ]
    }
    if (role === 'ADMIN') {
      return [
        { key: 'contact', to: '/admin/reglages', done: Boolean((await readSettings(db)).contactEmail) },
        { key: 'doula', to: '/admin/doulas', done: await some(db.user.count({ where: { role: 'DOULA', staffStatus: { in: ['ACTIVE', 'INVITED'] } } })) },
        { key: 'reviewer', to: '/admin/doulas/relecteurs', done: await some(db.user.count({ where: { role: 'REVIEWER', staffStatus: { in: ['ACTIVE', 'INVITED'] } } })) },
        { key: 'offer', to: '/admin/offres', done: await some(db.offer.count({ where: { isActive: true, priceCents: { gt: 0 } } })) },
        { key: 'publish', to: '/admin/publication', done: await some(db.content.count({ where: { publishedId: { not: null } } })) },
      ]
    }
    return []
  }
  const list = await steps()
  // Tout est fait : la liste a fini de servir
  return list.length && list.some(({ done }) => !done) ? list : null
}

export const hideGuide = (db: PrismaClient, userId: string, now = new Date()) => db.user.update({ where: { id: userId }, data: { guideHiddenAt: now }, select: { id: true } })
