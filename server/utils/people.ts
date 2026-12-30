import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { listContents } from './contents/tasks'
import { currentEnrollment } from './doulas'

export const MOTHER_STATES = ['free', 'active', 'suspended', 'ended'] as const
export type MotherState = typeof MOTHER_STATES[number]
const MOTHER_PAGE = 50

/** Les mères, pour l'administrateur : leur doula, leur formule et leur dernière vente. Ni adresse, ni date, ni message, ni pause. */
export async function listMothers(db: PrismaClient, { state, page = 1 }: { state?: MotherState, page?: number }, now = new Date()) {
  const filters: Record<MotherState, Prisma.UserWhereInput> = {
    free: { enrollments: { none: {} } },
    active: { enrollments: { some: { endsAt: { gt: now }, status: 'ACTIVE' } } },
    suspended: { enrollments: { some: { endsAt: { gt: now }, status: 'SUSPENDED' } } },
    ended: { enrollments: { some: {}, none: currentEnrollment(now) } },
  }
  const where: Prisma.UserWhereInput = { role: 'MOTHER', ...state && filters[state] }
  const rows = await db.user.findMany({
    where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * MOTHER_PAGE, take: MOTHER_PAGE,
    select: {
      id: true, firstName: true, createdAt: true,
      enrollments: { orderBy: { endsAt: 'desc' }, take: 1, select: { id: true, status: true, endsAt: true, order: { select: { proposalId: true } }, doula: { select: { id: true, firstName: true } }, cohort: { select: { name: true } }, offer: { select: { translations: { where: { locale: 'FR' }, select: { name: true } } } } } },
      discoveryCalls: { where: { status: 'BOOKED', startsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true, doula: { select: { firstName: true } } } },
    },
  })
  return {
    page, pages: Math.max(1, Math.ceil(await db.user.count({ where }) / MOTHER_PAGE)),
    mothers: rows.map(({ enrollments: [enrollment], discoveryCalls: [call], ...mother }) => ({
      ...mother, call: call ?? null,
      state: (!enrollment ? 'free' : enrollment.endsAt <= now || enrollment.status === 'ENDED' ? 'ended' : enrollment.status === 'SUSPENDED' ? 'suspended' : 'active') as MotherState,
      doula: enrollment?.doula ?? null, group: enrollment?.cohort?.name ?? null, offer: enrollment?.offer.translations[0]?.name ?? null, saleId: enrollment?.order?.proposalId ?? null,
    })),
  }
}

/** Recherche de l'administrateur : un prénom, une adresse entière, un groupe ou un texte du site. Dix lignes au plus par sorte. */
export async function searchAll(db: PrismaClient, text: string) {
  const isEmail = text.includes('@'), contains = { contains: text, mode: 'insensitive' as const }, take = 10
  const people = isEmail ? { email: text.toLowerCase() } : { firstName: contains }
  const users = await db.user.findMany({ where: people, orderBy: { firstName: 'asc' }, take: 20, select: { id: true, firstName: true, role: true, enrollments: { orderBy: { endsAt: 'desc' }, take: 1, select: { order: { select: { proposalId: true } }, doula: { select: { firstName: true } } } } } })
  const calls = await db.discoveryCall.findMany({ where: people, orderBy: { startsAt: 'desc' }, take, select: { id: true, firstName: true, startsAt: true, doula: { select: { firstName: true } } } })
  const cohorts = isEmail ? [] : await db.cohort.findMany({ where: { name: contains }, orderBy: { startsAt: 'desc' }, take, select: { id: true, name: true, startsAt: true } })
  const contents = isEmail ? [] : (await listContents(db)).filter(({ name }) => name.toLocaleLowerCase('fr').includes(text.toLocaleLowerCase('fr'))).slice(0, take).map(({ id, name }) => ({ id, name }))
  return { users: users.map(({ enrollments: [access], ...user }) => ({ ...user, doula: access?.doula.firstName ?? null, saleId: access?.order?.proposalId ?? null })), calls, cohorts, contents }
}

const MINUTE = 60_000
/** « État du service » : seulement ce que la base sait. Un e-mail en retard de dix minutes veut dire que le processus des envois est arrêté. */
export async function readService(db: PrismaClient, now = new Date()) {
  const late = new Date(now.getTime() - 10 * MINUTE)
  const waiting = { sentAt: null, cancelledAt: null, expiresAt: { gt: now }, tries: { lt: 2 } }
  const counts = await Promise.all([
    db.callNotice.count({ where: { ...waiting, sendAt: { lt: late } } }), db.accountNotice.count({ where: { ...waiting, sendAt: { lt: late } } }),
    db.saleNotice.count({ where: { ...waiting, createdAt: { lt: late } } }), db.agendaNotice.count({ where: { ...waiting, createdAt: { lt: late } } }),
  ])
  const latest = await Promise.all([db.callNotice.aggregate({ _max: { sentAt: true } }), db.accountNotice.aggregate({ _max: { sentAt: true } }), db.saleNotice.aggregate({ _max: { sentAt: true } }), db.agendaNotice.aggregate({ _max: { sentAt: true } })])
  const last = Math.max(...latest.map(({ _max }) => _max.sentAt?.getTime() ?? 0))
  return { now, lateMails: counts.reduce((sum, n) => sum + n, 0), lastMail: last ? new Date(last) : null }
}
