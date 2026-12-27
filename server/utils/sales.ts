import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { getSaleNumber, NOTICE_DAYS } from '../../shared/utils/sales'
import type { SaleState } from '../../shared/utils/sales'
import { canCloseAfter } from './disputes'
import { listPaused } from './pause'
import { getRefundable, getRefunded } from './refunds'
import { lockSale, recordSale } from './sale-journal'

const DAY = 24 * 60 * 60_000
export const SALES_PAGE = 25
const NAME = { select: { firstName: true } } as const
const OFFER = { select: { type: true, translations: { where: { locale: 'FR' }, select: { name: true } } } } as const

const paid = { status: 'PAID' } satisfies Prisma.PaymentWhereInput
const isLate = { orders: { some: { payments: { some: { status: 'FAILED' } } } } } satisfies Prisma.ProposalWhereInput
const isRefunded = { orders: { some: { payments: { some: { refunds: { some: { status: { not: 'FAILED' } } } } } } } } satisfies Prisma.ProposalWhereInput
const isPaid = { orders: { some: { payments: { some: paid } } } } satisfies Prisma.ProposalWhereInput

/** Un seul état par vente, le plus utile d'abord : remboursée, en retard, payée, puis l'état de la proposition. */
const WHERE: Record<SaleState, (now: Date) => Prisma.ProposalWhereInput> = {
  refunded: () => isRefunded,
  late: () => ({ AND: [isLate, { NOT: isRefunded }] }),
  paid: () => ({ AND: [isPaid, { NOT: isRefunded }, { NOT: isLate }] }),
  sent: now => ({ status: 'SENT', expiresAt: { gt: now }, NOT: isPaid }),
  expired: now => ({ status: 'SENT', expiresAt: { lte: now }, NOT: isPaid }),
  cancelled: () => ({ status: 'CANCELLED', NOT: isPaid }),
}

const LINE = {
  id: true, status: true, expiresAt: true, createdAt: true, priceCents: true, currency: true, installmentCount: true,
  call: NAME, offer: OFFER, callDoula: NAME, cohort: { select: { id: true, name: true, doula: NAME } },
  orders: { orderBy: { createdAt: 'desc' }, select: {
    id: true, status: true, attention: true, createdAt: true, userId: true, user: NAME, doula: NAME, enrollment: { select: { id: true, status: true, doula: NAME } },
    payments: { orderBy: { installmentNumber: 'asc' }, select: { id: true, installmentNumber: true, amountCents: true, currency: true, status: true, dueAt: true, paidAt: true, refunds: { orderBy: { createdAt: 'asc' }, select: { id: true, amountCents: true, status: true, reason: true, createdAt: true } }, disputes: { orderBy: { createdAt: 'asc' }, select: { id: true, status: true, amountCents: true, dueAt: true } } } },
  } },
} satisfies Prisma.ProposalSelect
type Line = Prisma.ProposalGetPayload<{ select: typeof LINE }>

/** Une proposition reprise après son expiration garde ses anciens essais : on montre celui qui a été payé, sinon le dernier. */
const pickOrder = ({ orders }: Line) => orders.find(({ payments }) => payments.some(({ status }) => status === 'PAID')) ?? orders[0]

const isPausedSale = (line: Line, paused: Map<string, unknown>) => line.orders.some(({ userId }) => userId !== null && paused.has(userId))
const findPaused = (db: PrismaClient, lines: Line[]) => listPaused(db, lines.flatMap(({ orders }) => orders.flatMap(({ userId }) => userId ?? [])))

function describe(line: Line, paused: Map<string, unknown>, now: Date) {
  const order = pickOrder(line)
  const payments = order?.payments ?? []
  const received = payments.filter(({ status }) => status === 'PAID').reduce((sum, { amountCents }) => sum + amountCents, 0)
  const refunded = payments.reduce((sum, payment) => sum + getRefunded(payment), 0)
  const state: SaleState = refunded
    ? 'refunded'
    : payments.some(({ status }) => status === 'FAILED')
      ? 'late'
      : received ? 'paid' : line.status === 'CANCELLED' ? 'cancelled' : line.expiresAt > now ? 'sent' : 'expired'
  return {
    /** Compte en pause : ne pas relancer. Jamais dans l'export comptable. */
    isPaused: isPausedSale(line, paused),
    id: line.id, state, attention: order?.attention ?? null, number: order ? getSaleNumber(order.id) : null,
    // Compte supprimé : plus aucun prénom
    client: order?.user?.firstName ?? line.call?.firstName ?? null,
    offer: line.offer.translations[0]?.name ?? '', cohort: line.cohort?.name ?? null,
    callDoula: line.callDoula.firstName,
    doula: order?.enrollment?.doula.firstName ?? order?.doula?.firstName ?? line.cohort?.doula.firstName ?? line.callDoula.firstName,
    totalCents: line.priceCents, currency: line.currency, installmentCount: line.installmentCount, receivedCents: received, refundedCents: refunded,
    createdAt: line.createdAt, expiresAt: line.expiresAt,
  }
}

export async function listSales(db: PrismaClient, { state, page }: { state: SaleState | 'todo' | null, page: number }, now = new Date()) {
  const where: Prisma.ProposalWhereInput = state === 'todo' ? { orders: { some: { attention: { not: null } } } } : state ? WHERE[state](now) : {}
  const rows = await db.proposal.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: page * SALES_PAGE, take: SALES_PAGE + 1, select: LINE })
  const paused = await findPaused(db, rows)
  return { sales: rows.slice(0, SALES_PAGE).map(row => describe(row, paused, now)), hasMore: rows.length > SALES_PAGE }
}

/** Une vente, avec son historique. Ni e-mail, ni téléphone, ni date de grossesse. */
export async function readSale(db: PrismaClient, id: string, now = new Date()) {
  const line = await db.proposal.findUnique({ where: { id }, select: { ...LINE, renewals: true, includedAppointments: true, accessMonths: true } })
  if (!line) return null
  const order = pickOrder(line)
  const upcoming = order?.enrollment?.status === 'SUSPENDED'
    ? await db.appointment.findMany({ where: { enrollmentId: order.enrollment.id, status: 'SCHEDULED', startsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, select: { id: true, startsAt: true } })
    : []
  const events = await db.saleEvent.findMany({ where: { OR: [{ proposalId: id }, { orderId: { in: line.orders.map(row => row.id) } }] }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: 200 })
  const actors = new Map((await db.user.findMany({ where: { id: { in: events.flatMap(({ actorId }) => actorId ?? []) } }, select: { id: true, firstName: true } })).map(row => [row.id, row.firstName]))
  return {
    ...describe(line, await findPaused(db, [line]), now),
    includedAppointments: line.includedAppointments, accessMonths: line.accessMonths,
    orderId: order?.id ?? null, hasAccount: Boolean(order?.user),
    access: order?.enrollment?.status ?? null,
    /** Accès suspendu : ses rendez-vous restent prévus, tant que l'administrateur ne les annule pas. */
    upcoming,
    /** Suivie seule : sa doula se change ici. Dans un groupe, c'est le groupe qui change de doula. */
    enrollmentId: line.cohort ? null : order?.enrollment?.id ?? null, cohortId: line.cohort?.id ?? null,
    payments: (order?.payments ?? []).map(({ refunds: _, currency: __, disputes: ___, ...payment }) => payment),
    disputes: (order?.payments ?? []).flatMap(({ installmentNumber, disputes }) => disputes.map(dispute => ({ ...dispute, installmentNumber }))),
    /** Contestation perdue : lui seul décide de fermer l'accès, ou non. */
    canClose: canCloseAfter({ access: order?.enrollment?.status ?? null, disputes: (order?.payments ?? []).flatMap(({ disputes }) => disputes) }),
    refunds: (order?.payments ?? []).flatMap(({ installmentNumber, refunds }) => refunds.map(refund => ({ ...refund, installmentNumber }))),
    refundableCents: (order?.payments ?? []).reduce((sum, payment) => sum + getRefundable(payment), 0),
    canResend: line.status === 'SENT' && Boolean(line.call), canCancel: line.status === 'SENT',
    events: events.map(({ id, action, actor, actorId, amountCents, installment, at }) => ({ id, action, actor, by: actorId ? actors.get(actorId) ?? null : null, amountCents, installment, at })),
  }
}
export type Sale = NonNullable<Awaited<ReturnType<typeof readSale>>>

/** L'administrateur a réglé un cas à part, sans remboursement. */
export function resolveSale(db: PrismaClient, adminId: string, orderId: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const found = await tx.order.findUnique({ where: { id: orderId }, select: { proposalId: true } })
    if (!found) return false
    await lockSale(tx, { proposalId: found.proposalId, orderId })
    const { count } = await tx.order.updateMany({ where: { id: orderId, attention: { not: null } }, data: { attention: null } })
    if (count) await recordSale(tx, { proposalId: found.proposalId, orderId, actor: 'ADMIN', actorId: adminId, action: 'settled' }, now)
    return count === 1
  })
}

/** Ce que l'accueil de l'administrateur signale. */
export async function countSales(db: PrismaClient, now = new Date()) {
  return {
    late: await db.proposal.count({ where: WHERE.late(now) }),
    todo: await db.order.count({ where: { attention: { not: null } } }),
    expiring: await db.proposal.count({ where: { status: 'SENT', expiresAt: { gt: now, lte: new Date(now.getTime() + 2 * DAY) } } }),
  }
}

/** Les achats d'une mère. Seulement les siens : le filtre est dans la requête. */
export async function readPurchases(db: PrismaClient, userId: string, now = new Date()) {
  const orders = await db.order.findMany({
    where: { userId }, orderBy: { createdAt: 'desc' },
    select: {
      id: true, totalCents: true, currency: true, installmentCount: true, providerMethodId: true, offer: OFFER,
      enrollment: { select: { status: true, endsAt: true, includedAppointments: true, doula: NAME, cohort: { select: { sessions: { where: { endsAt: { gt: now }, status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, select: { startsAt: true, endsAt: true } } } } } },
      payments: { orderBy: { installmentNumber: 'asc' }, select: { id: true, installmentNumber: true, amountCents: true, status: true, failure: true, dueAt: true, paidAt: true, refunds: { where: { status: { not: 'FAILED' } }, select: { amountCents: true } } } },
    },
  })
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
  return {
    timezone, noticeDays: NOTICE_DAYS,
    purchases: orders.map(({ id, offer, enrollment, payments, providerMethodId, ...order }) => ({
      ...order, id, number: getSaleNumber(id), offer: offer.translations[0]?.name ?? '', type: offer.type,
      /** Des échéances à venir, et aucune en retard : la carte peut changer. */
      canChangeCard: providerMethodId !== null && payments.some(({ status }) => status === 'PENDING') && !payments.some(({ status }) => status === 'FAILED'),
      access: enrollment && { status: enrollment.endsAt <= now ? 'ENDED' as const : enrollment.status, endsAt: enrollment.endsAt, includedAppointments: enrollment.includedAppointments, doula: enrollment.doula.firstName, sessions: enrollment.cohort?.sessions ?? [] },
      payments: payments.map(({ refunds, ...payment }) => ({ ...payment, receipt: `${getSaleNumber(id)}-${payment.installmentNumber}`, refundedCents: refunds.reduce((sum, { amountCents }) => sum + amountCents, 0) })),
    })),
  }
}

/** Un tableur exécute une cellule qui commence par ces signes. Une apostrophe la rend inoffensive. */
export const csvCell = (value: string | number | null): string => {
  if (typeof value === 'number') return String(value)
  const text = (value ?? '').replace(/[\r\n]+/g, ' ')
  return `"${(/^[\s]*[=+\-@\t|%]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
}
const money = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')

/** Une ligne par paiement reçu et par remboursement, pour la comptabilité. Aucun nom, aucun e-mail. */
export async function exportSales(db: PrismaClient, { from, to }: { from: Date, to: Date }): Promise<string> {
  const during = { gte: from, lt: to }
  const about = { order: { select: { id: true, offer: OFFER, callDoula: NAME, doula: NAME } } } as const
  const payments = await db.payment.findMany({ where: { paidAt: during }, select: { amountCents: true, currency: true, installmentNumber: true, paidAt: true, providerPaymentId: true, ...about } })
  const refunds = await db.refund.findMany({ where: { createdAt: during, status: 'SUCCEEDED' }, select: { amountCents: true, currency: true, createdAt: true, providerRefundId: true, payment: { select: { installmentNumber: true, ...about } } } })
  const rows = [
    ...payments.map(row => ({ at: row.paidAt!, kind: 'Paiement', ref: row.providerPaymentId, ...row })),
    ...refunds.map(({ payment, createdAt, providerRefundId, ...row }) => ({ at: createdAt, kind: 'Remboursement', ref: providerRefundId, ...payment, ...row })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime())
  const head = ['Date (UTC)', 'Type', 'Numéro', 'Échéance', 'Offre', 'Montant reçu', 'Montant remboursé', 'Devise', 'Doula de l\'appel', 'Doula qui accompagne', 'Référence du paiement']
  const lines = rows.map(({ at, kind, ref, order, installmentNumber, amountCents, currency }) => [
    csvCell(at.toISOString().slice(0, 19).replace('T', ' ')), csvCell(kind), csvCell(getSaleNumber(order.id)), csvCell(installmentNumber), csvCell(order.offer.translations[0]?.name ?? ''),
    // Un nombre positif dans sa colonne : jamais de cellule qui commence par un signe moins
    `"${kind === 'Paiement' ? money(amountCents) : ''}"`, `"${kind === 'Paiement' ? '' : money(amountCents)}"`, csvCell(currency), csvCell(order.callDoula?.firstName ?? ''), csvCell(order.doula?.firstName ?? ''), csvCell(ref),
  ].join(';'))
  // La marque du début dit à Excel que le fichier est en UTF-8
  return `\uFEFF${[head.map(csvCell).join(';'), ...lines].join('\r\n')}\r\n`
}
