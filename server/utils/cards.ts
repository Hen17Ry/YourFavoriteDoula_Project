import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { HOLD_MINUTES } from '../../shared/utils/sales'
import type { StartResult } from './checkout'
import type { CardState, PaymentProvider } from './payments/provider'
import { isPaused } from './pause'
import { lockSale, recordSale } from './sale-journal'

type Tx = Prisma.TransactionClient
const STUCK = 60_000

/** Une carte qui ne sert plus. Notée dans la transaction, effacée chez le prestataire par le worker, même après une panne. */
export async function forgetCard(tx: Tx, methodRef: string | null): Promise<void> {
  if (methodRef) await tx.forgottenCard.createMany({ data: [{ methodRef }], skipDuplicates: true })
}

/** Efface chez le prestataire les cartes notées. Une carte encore utilisée par une vente n'est jamais effacée. */
export async function eraseCard(db: PrismaClient, provider: PaymentProvider, methodRef: string): Promise<void> {
  if (!await db.order.count({ where: { providerMethodId: methodRef } })) await provider.forgetCard(methodRef)
  await db.forgottenCard.deleteMany({ where: { methodRef } })
}

/** Une mère change la carte de ses échéances à venir. Une échéance en retard se paie d'abord : sa carte sert ensuite aux suivantes. */
export async function startCardChange(db: PrismaClient, provider: PaymentProvider, userId: string, orderId: string, siteUrl: string, now = new Date()): Promise<StartResult> {
  const old = await db.cardChange.findFirst({ where: { orderId, status: 'OPEN', order: { userId } }, select: { id: true, expiresAt: true } })
  if (old && old.expiresAt <= now) await refreshCard(db, provider, old.id, now)
  const change = await db.$transaction(async (tx) => {
    const found = await tx.order.findFirst({ where: { id: orderId, userId }, select: { proposalId: true } })
    if (!found) return 'unknown'
    if (await isPaused(tx, userId)) return 'unavailable'
    await lockSale(tx, { proposalId: found.proposalId, orderId })
    const { status, currency, providerMethodId, payments } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, currency: true, providerMethodId: true, payments: { select: { status: true } } } })
    if (status !== 'PARTIALLY_PAID' || !providerMethodId || !payments.some(row => row.status === 'PENDING') || payments.some(row => row.status === 'FAILED')) return 'unavailable'
    const about = { currency, methodRef: providerMethodId }
    const open = await tx.cardChange.findFirst({ where: { orderId, status: 'OPEN' } })
    if (open && (open.url || now.getTime() - open.createdAt.getTime() < STUCK)) return { ...about, ...open }
    if (open) await tx.cardChange.update({ where: { id: open.id }, data: { status: 'EXPIRED' } })
    return { ...about, ...await tx.cardChange.create({ data: { orderId, expiresAt: new Date(now.getTime() + HOLD_MINUTES * 60_000), createdAt: now } }) }
  })
  if (typeof change === 'string') return { status: change }
  if (change.url) return { status: 'open', url: change.url }
  const back = `${siteUrl}/espace/achats?carte=`
  const { providerId, url } = await provider.createCardPage({ reference: change.id, methodRef: change.methodRef, currency: change.currency, returnUrl: `${back}ok`, cancelUrl: `${back}non`, expiresAt: change.expiresAt })
  await db.cardChange.update({ where: { id: change.id }, data: { providerId, url } })
  return { status: 'open', url }
}

/** Demande au prestataire où en est une page de carte restée ouverte. */
export async function refreshCard(db: PrismaClient, provider: PaymentProvider, id: string, now = new Date()): Promise<void> {
  const change = await db.cardChange.findUnique({ where: { id } })
  if (change?.status !== 'OPEN') return
  const state = change.providerId ? await provider.readCard(change.providerId) : null
  if (state) await applyCard(db, state, now)
  else if (change.expiresAt <= now) await db.cardChange.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'EXPIRED' } })
}

/** Enregistre la nouvelle carte. L'ancienne s'efface. Vente arrêtée entre-temps : c'est la nouvelle qui s'efface. */
export async function applyCard(db: PrismaClient, { reference, status, methodRef }: CardState, now = new Date()): Promise<void> {
  if (status === 'open' || !/^[\da-f-]{36}$/.test(reference)) return
  await db.$transaction(async (tx) => {
    const found = await tx.cardChange.findUnique({ where: { id: reference }, select: { orderId: true, order: { select: { proposalId: true } } } })
    if (!found) return
    const { orderId, order: { proposalId } } = found
    await lockSale(tx, { proposalId, orderId })
    const isDone = status === 'done' && methodRef !== null
    const { count } = await tx.cardChange.updateMany({ where: { id: reference, status: isDone ? { in: ['OPEN', 'EXPIRED'] } : 'OPEN' }, data: { status: isDone ? 'PAID' : 'EXPIRED' } })
    if (!count || !isDone) return
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, providerMethodId: true } })
    if (order.status !== 'PARTIALLY_PAID' || !order.providerMethodId) return forgetCard(tx, methodRef)
    if (order.providerMethodId !== methodRef) await forgetCard(tx, order.providerMethodId)
    await tx.order.update({ where: { id: orderId }, data: { providerMethodId: methodRef } })
    await recordSale(tx, { proposalId, orderId, actor: 'MOTHER', action: 'card_changed' }, now)
  })
}
