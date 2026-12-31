import type { PrismaClient } from '../../prisma/generated/client'
import { randomToken, sha256 } from './crypto'
import { findOwnCall, getCallRoom } from './calls'
import { findCare } from './care'

/**
 * Où en est une mère, pour choisir son accueil. Une seule réponse, la plus avancée. Un appel ou une proposition est à elle par son
 * compte, ou par son adresse confirmée si l'appel n'a pas de compte : la page ne donne jamais ceux d'une autre.
 */
export type Situation
  = | { state: 'care' }
    | { state: 'proposal', offer: string, doula: string, expiresAt: Date }
    | { state: 'call', startsAt: Date, endsAt: Date, timezone: string, channel: 'VIDEO' | 'PHONE', doula: string, joinUrl: string | null }
    | { state: 'called', doula: string }
    | { state: 'ended', doula: string, endedAt: Date }
    | { state: 'free' }

const findProposal = async (db: PrismaClient, userId: string, now: Date) => {
  const { email } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
  return db.proposal.findFirst({
    where: { status: 'SENT', expiresAt: { gt: now }, call: { is: { OR: [{ userId }, { email, userId: null }] } } }, orderBy: { createdAt: 'desc' },
    select: { id: true, expiresAt: true, offer: { select: { translations: { where: { locale: 'FR' }, select: { name: true } } } }, callDoula: { select: { firstName: true } } },
  })
}
export async function readSituation(db: PrismaClient, userId: string, now = new Date()): Promise<Situation> {
  if (await findCare(db, userId, now)) return { state: 'care' }
  const proposal = await findProposal(db, userId, now)
  if (proposal) return { state: 'proposal', offer: proposal.offer.translations[0]?.name ?? '', doula: proposal.callDoula.firstName, expiresAt: proposal.expiresAt }
  const call = await findOwnCall(db, userId, now)
  if (call) return { state: 'call', startsAt: call.startsAt, endsAt: call.endsAt, timezone: call.timezone, channel: call.channel, doula: call.doula.firstName, joinUrl: getCallRoom(call, now) }
  const last = await db.enrollment.findFirst({ where: { userId }, orderBy: { endsAt: 'desc' }, select: { endsAt: true, doula: { select: { firstName: true } } } })
  if (last) return { state: 'ended', doula: last.doula.firstName, endedAt: last.endsAt < now ? last.endsAt : now }
  const { email } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
  // Appel fait, et la doula n'a pas encore répondu. « Pas adapté » ne s'écrit jamais ici : la doula lui envoie un mot.
  const done = await db.discoveryCall.findFirst({
    where: { status: 'COMPLETED', notSuitableAt: null, proposals: { none: {} }, startsAt: { gt: new Date(now.getTime() - 14 * 24 * 60 * 60_000) }, OR: [{ userId }, { email, userId: null }] },
    orderBy: { startsAt: 'desc' }, select: { doula: { select: { firstName: true } } },
  })
  return done ? { state: 'called', doula: done.doula.firstName } : { state: 'free' }
}

/**
 * Un lien personnel tout neuf vers sa propre proposition. Le même que dans l'e-mail : la page qui l'ouvre reste la seule à savoir
 * payer. Les liens déjà envoyés marchent encore.
 */
export async function openOwnProposal(db: PrismaClient, userId: string, now = new Date()): Promise<string | null> {
  const token = randomToken()
  const proposal = await findProposal(db, userId, now)
  if (!proposal) return null
  await db.proposalLink.create({ data: { tokenHash: sha256(token), proposalId: proposal.id } })
  return `/proposition#${token}`
}
