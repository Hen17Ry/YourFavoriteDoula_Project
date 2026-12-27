import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { getSchedule, PROPOSAL_DAYS } from '../../shared/utils/sales'
import { sha256 } from './crypto'
import { isBookable } from './doulas'
import { getAccessEnd } from './enrollments'
import { countTaken } from './cohort-places'
import { lockSale, recordSale } from './sale-journal'
import { planSaleNotice } from './sale-notices'

const DAY = 24 * 60 * 60_000
/** Propositions envoyées par une doula en 24 heures. Un compte volé ne peut pas écrire à beaucoup de monde. */
export const MAX_PROPOSALS = 10
/** Nouveaux liens pour une même proposition. */
export const MAX_RENEWALS = 5

const NAME = { translations: { where: { locale: 'FR' }, select: { name: true, description: true } } } as const
const getExpiry = (now: Date) => new Date(now.getTime() + PROPOSAL_DAYS * DAY)
const openCohort = (now: Date) => ({ status: 'OPEN', startsAt: { gt: now }, offer: { isActive: true } }) satisfies Prisma.CohortWhereInput

/** Ce qu'une doula peut proposer. D'un groupe d'une autre : les dates, le prénom de sa doula et les places. Ni nom, ni participante, ni lien visio. */
export async function listProposable(db: PrismaClient, now = new Date()) {
  const offers = await db.offer.findMany({
    where: { isActive: true, priceCents: { gt: 0 } }, orderBy: { createdAt: 'asc' },
    select: { id: true, type: true, priceCents: true, currency: true, includedAppointments: true, translations: NAME.translations },
  })
  const cohorts = await db.cohort.findMany({
    where: { ...openCohort(now), doula: { staffStatus: 'ACTIVE' } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    select: { id: true, offerId: true, startsAt: true, endsAt: true, capacity: true, doula: { select: { firstName: true } } },
  })
  const rows = []
  for (const { capacity, doula, ...cohort } of cohorts) rows.push({ ...cohort, doula: doula.firstName, places: Math.max(0, capacity - await countTaken(db, cohort.id, now)) })
  return { offers: offers.map(({ translations, ...offer }) => ({ ...offer, name: translations[0]?.name ?? '' })), cohorts: rows.filter(({ places }) => places > 0) }
}

export type ProposalResult = 'sent' | 'unknown' | 'already' | 'not-done' | 'offer' | 'cohort-full' | 'doula' | 'address' | 'full'

type Terms = Pick<Prisma.ProposalUncheckedCreateInput, 'priceCents' | 'currency' | 'includedAppointments' | 'accessMonths'>
/** Offre et groupe encore ouverts, et doula encore là. Le prix est lu ici, dans la base. */
async function readTerms(tx: Prisma.TransactionClient, { offerId, cohortId, callDoulaId }: { offerId: string, cohortId: string | null, callDoulaId: string }, now: Date): Promise<Terms | 'offer' | 'cohort-full' | 'doula'> {
  const offer = await tx.offer.findUnique({ where: { id: offerId } })
  if (!offer?.isActive || offer.priceCents <= 0 || (offer.type === 'GROUP') !== (cohortId !== null)) return 'offer'
  if (cohortId) {
    const cohort = await tx.cohort.findFirst({ where: { id: cohortId, offerId, ...openCohort(now) }, select: { capacity: true, doula: { select: { staffStatus: true } } } })
    if (!cohort) return 'offer'
    if (cohort.doula.staffStatus !== 'ACTIVE') return 'doula'
    if (await countTaken(tx, cohortId, now) >= cohort.capacity) return 'cohort-full'
  }
  else if (!await isBookable(tx, callDoulaId)) return 'doula'
  const { priceCents, currency, includedAppointments, accessMonths } = offer
  return { priceCents, currency, includedAppointments, accessMonths }
}

/** La doula envoie une proposition, après son propre appel « fait ». Elle ne choisit aucun prix. */
export function sendProposal(db: PrismaClient, doulaId: string, { callId, offerId, cohortId, installments }: { callId: string, offerId: string, cohortId: string | null, installments: 1 | 3 }, now = new Date()): Promise<ProposalResult> {
  return db.$transaction(async (tx) => {
    // Une demande à la fois par doula, pour le plafond, puis par appel
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${doulaId}, 7))`
    await tx.$queryRaw`SELECT 1 FROM discovery_calls WHERE id = ${callId}::uuid FOR UPDATE`
    const call = await tx.discoveryCall.findFirst({ where: { id: callId, doulaId }, select: { status: true, email: true } })
    if (!call) return 'unknown'
    if (call.status !== 'COMPLETED') return 'not-done'
    const known = await tx.proposal.findFirst({ where: { callId, status: { not: 'CANCELLED' } }, select: { id: true, status: true, expiresAt: true } })
    if (known && (known.status === 'ACCEPTED' || known.expiresAt > now)) return 'already'
    if (await tx.proposal.count({ where: { callDoulaId: doulaId, createdAt: { gt: new Date(now.getTime() - DAY) } } }) >= MAX_PROPOSALS) return 'full'
    // Un compte a un seul rôle : une personne de l'équipe achète avec une autre adresse
    if (await tx.user.count({ where: { email: call.email, role: { not: 'MOTHER' } } })) return 'address'
    const terms = await readTerms(tx, { offerId, cohortId, callDoulaId: doulaId }, now)
    if (typeof terms === 'string') return terms
    if (known && !await stopProposal(tx, known.id, now)) return 'already'
    const { id } = await tx.proposal.create({ data: { ...terms, callId, callDoulaId: doulaId, offerId, cohortId, installmentCount: installments, expiresAt: getExpiry(now), createdAt: now } })
    await planSaleNotice(tx, { key: `proposal:${id}:0`, kind: 'PROPOSAL', proposalId: id }, now)
    await recordSale(tx, { proposalId: id, actor: 'DOULA', actorId: doulaId, action: 'proposal_sent', amountCents: terms.priceCents }, now)
    return 'sent'
  })
}

/** Une commande pas encore payée s'arrête : sa place se libère, et ses échéances ne seront jamais demandées. */
async function dropOrder(tx: Prisma.TransactionClient, proposalId: string): Promise<void> {
  const order = await tx.order.findFirst({ where: { proposalId, status: 'PENDING' }, select: { id: true } })
  if (!order) return
  await tx.payment.updateMany({ where: { orderId: order.id, status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'CANCELLED' } })
  await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED', heldUntil: null } })
}
const isBeingPaid = async (tx: Prisma.TransactionClient, proposalId: string, now: Date) =>
  await tx.paymentAttempt.count({ where: { status: 'OPEN', expiresAt: { gt: now }, payment: { order: { proposalId } } } }) > 0

/** Remplacée par une autre. Renvoie false si elle vient d'être payée, ou si un paiement est en cours. */
async function stopProposal(tx: Prisma.TransactionClient, id: string, now: Date): Promise<boolean> {
  await lockSale(tx, { proposalId: id })
  if (await isBeingPaid(tx, id, now)) return false
  const { count } = await tx.proposal.updateMany({ where: { id, status: 'SENT' }, data: { status: 'CANCELLED' } })
  if (count) await dropOrder(tx, id)
  return count === 1
}

/** L'administrateur annule. Un paiement déjà commencé peut encore arriver : il n'ouvrira rien, et sera à rembourser. */
export function cancelProposal(db: PrismaClient, adminId: string, id: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockSale(tx, { proposalId: id })
    const { count } = await tx.proposal.updateMany({ where: { id, status: 'SENT' }, data: { status: 'CANCELLED' } })
    if (!count) return false
    await dropOrder(tx, id)
    await recordSale(tx, { proposalId: id, actor: 'ADMIN', actorId: adminId, action: 'proposal_cancelled' }, now)
    return true
  })
}

export type RenewResult = 'sent' | 'unknown' | 'busy' | 'full' | 'offer' | 'cohort-full' | 'doula'
/**
 * Nouveau lien, toujours envoyé à l'adresse de l'appel. Une proposition expirée reprend le prix du jour ; une
 * proposition valable garde le sien et sa date.
 */
export function renewProposal(db: PrismaClient, id: string, by: 'MOTHER' | { adminId: string }, now = new Date()): Promise<RenewResult> {
  return db.$transaction(async (tx) => {
    await lockSale(tx, { proposalId: id })
    const proposal = await tx.proposal.findUnique({ where: { id } })
    if (proposal?.status !== 'SENT' || !proposal.callId) return 'unknown'
    const isExpired = proposal.expiresAt <= now
    if (by === 'MOTHER' && !isExpired) return 'unknown'
    if (await isBeingPaid(tx, id, now)) return 'busy'
    if (proposal.renewals >= MAX_RENEWALS) return 'full'
    let terms = {}
    if (isExpired) {
      const found = await readTerms(tx, proposal, now)
      if (typeof found === 'string') return found
      terms = { ...found, expiresAt: getExpiry(now) }
      await dropOrder(tx, id)
    }
    const { renewals, priceCents } = await tx.proposal.update({ where: { id }, data: { ...terms, renewals: { increment: 1 } } })
    await planSaleNotice(tx, { key: `proposal:${id}:${renewals}`, kind: 'PROPOSAL', proposalId: id }, now)
    await recordSale(tx, { proposalId: id, ...(by === 'MOTHER' ? { actor: 'MOTHER' } : { actor: 'ADMIN', actorId: by.adminId }), action: by === 'MOTHER' ? 'proposal_renewed' : 'proposal_resent', amountCents: priceCents }, now)
    return 'sent'
  })
}

export async function findProposalByToken(db: PrismaClient, token: string): Promise<string | null> {
  return (await db.proposalLink.findUnique({ where: { tokenHash: sha256(token) }, select: { proposalId: true } }))?.proposalId ?? null
}

/** `paying` : une page de paiement est ouverte, ou sa confirmation est attendue. `problem` : payé, mais rien n'a pu s'ouvrir. */
export type ProposalState = 'open' | 'paid' | 'problem' | 'expired' | 'cancelled' | 'cohort-full' | 'unavailable'

/** Ce que montre le lien personnel. Ni prénom, ni e-mail, ni compte existant : un lien peut être transféré par erreur. */
/** Tout est lu au même instant : sinon, un paiement enregistré entre deux lectures ferait réapparaître le bouton « Payer ». */
export const readProposal = (db: PrismaClient, id: string, now = new Date()) =>
  db.$transaction(tx => readAtOnce(tx, id, now), { isolationLevel: 'RepeatableRead' })

async function readAtOnce(db: Prisma.TransactionClient, id: string, now: Date) {
  const row = await db.proposal.findUniqueOrThrow({
    where: { id },
    include: {
      offer: { select: { type: true, translations: NAME.translations } },
      callDoula: { select: { id: true, firstName: true } },
      call: { select: { timezone: true } },
      cohort: { select: { id: true, capacity: true, endsAt: true, status: true, startsAt: true, doula: { select: { id: true, firstName: true, staffStatus: true } }, sessions: { where: { status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, select: { startsAt: true, endsAt: true } } } },
      orders: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, attention: true, payments: { select: { attempts: { where: { status: 'OPEN', expiresAt: { gt: now } }, select: { id: true } } } } } },
    },
  })
  const { cohort, orders: [order] } = row
  const doula = cohort?.doula ?? row.callDoula
  const getState = async (): Promise<ProposalState> => {
    if (row.status === 'ACCEPTED') return 'paid'
    if (order?.attention) return 'problem'
    if (row.status === 'CANCELLED') return 'cancelled'
    if (row.expiresAt <= now) return 'expired'
    if (cohort ? cohort.doula.staffStatus !== 'ACTIVE' || cohort.startsAt <= now : !await isBookable(db, doula.id)) return 'unavailable'
    return cohort && await countTaken(db, cohort.id, now, order?.id) >= cohort.capacity ? 'cohort-full' : 'open'
  }
  const { priceCents, currency, installmentCount, includedAppointments, accessMonths, expiresAt } = row
  return {
    state: await getState(),
    paying: Boolean(order?.payments.some(({ attempts }) => attempts.length)),
    type: row.offer.type, offer: row.offer.translations[0]?.name ?? '', description: row.offer.translations[0]?.description ?? '',
    doula: doula.firstName, callDoula: row.callDoula.firstName, isOther: doula.id !== row.callDoula.id,
    sessions: cohort?.sessions ?? [],
    priceCents, currency, installmentCount, includedAppointments, accessMonths, expiresAt,
    schedule: getSchedule(priceCents, installmentCount, now),
    accessEnds: getAccessEnd({ accessMonths, purchasedAt: now, cohortEndsAt: cohort?.endsAt ?? null }),
    timezone: row.call?.timezone ?? 'Europe/Paris',
  }
}
export type ProposalView = Awaited<ReturnType<typeof readProposal>>

/** Ce que voit la doula de l'appel : envoyée, acceptée, ou plus valable. Rien d'autre sur la vente. */
export async function listCallProposals(db: PrismaClient, doulaId: string, callIds: string[], now = new Date()): Promise<Record<string, 'sent' | 'accepted' | 'expired'>> {
  const rows = await db.proposal.findMany({ where: { callDoulaId: doulaId, callId: { in: callIds } }, orderBy: { createdAt: 'asc' }, select: { callId: true, status: true, expiresAt: true } })
  return Object.fromEntries(rows.map(({ callId, status, expiresAt }) => [callId!, status === 'ACCEPTED' ? 'accepted' : status === 'SENT' && expiresAt > now ? 'sent' : 'expired'] as const))
}
