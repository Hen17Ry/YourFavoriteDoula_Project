import type { Prisma, PrismaClient, SaleNoticeKind } from '../../prisma/generated/client'
import { planAccountNotices } from './account-notices'
import { isRefused, isSurelyNotSent } from './call-notices'
import { randomToken, sha256 } from './crypto'
import type { SealedMail } from './mail'
import { maySend, seal } from './may-send'
import { buildSaleMail } from './sale-mails'
import { logSecurity } from './security-log'

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE
const STALE = 5 * MINUTE

interface Planned { key: string, kind: SaleNoticeKind, proposalId?: string | null, orderId?: string | null, paymentId?: string, amountCents?: number }

/** Écrit l'e-mail à envoyer dans la transaction de l'opération. La même clé, écrite deux fois, n'envoie qu'un e-mail. */
export async function planSaleNotice(tx: Prisma.TransactionClient, notice: Planned, now: Date): Promise<void> {
  await tx.saleNotice.createMany({ data: [{ ...notice, createdAt: now, expiresAt: new Date(now.getTime() + 3 * DAY) }], skipDuplicates: true })
}

/** Une vente attend une décision : chaque administrateur actif reçoit un e-mail, sans détail. */
export async function alertAdmins(tx: Prisma.TransactionClient, now: Date): Promise<void> {
  const admins = await tx.user.findMany({ where: { role: 'ADMIN', staffStatus: 'ACTIVE' }, select: { id: true } })
  await planAccountNotices(tx, 'SALE_ATTENTION', admins.map(({ id }) => id), null, now)
}

const isWaiting = (now: Date) => ({
  sentAt: null, cancelledAt: null, expiresAt: { gt: now },
  OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - STALE) }, tries: { lt: 2 } }],
}) satisfies Prisma.SaleNoticeWhereInput

export const findDueSaleNotices = (db: PrismaClient, now: Date) => db.saleNotice.findMany({ where: isWaiting(now), orderBy: { createdAt: 'asc' }, take: 500, select: { id: true } })

const OFFER = { select: { translations: { where: { locale: 'FR' }, select: { name: true } } } } as const
const READER = { select: { email: true, firstName: true, timezone: true } } as const

/** Envoie un message, une seule fois. Même règle que deliverNotice() : dans le doute, il ne repart pas. */
export async function deliverSaleNotice(db: PrismaClient, id: string, send: (mail: SealedMail) => Promise<void>, siteUrl: string, now = new Date()): Promise<'sent' | 'skipped'> {
  const { count } = await db.saleNotice.updateMany({ where: { id, ...isWaiting(now) }, data: { claimedAt: now, tries: { increment: 1 } } })
  if (!count) return 'skipped'
  const { kind, amountCents, proposal, order, payment } = await db.saleNotice.findUniqueOrThrow({
    where: { id },
    select: {
      kind: true, amountCents: true,
      proposal: { select: { id: true, status: true, expiresAt: true, call: { select: { userId: true, ...READER.select } }, callDoula: { select: { firstName: true } } } },
      order: { select: { id: true, userId: true, currency: true, installmentCount: true, user: READER, offer: OFFER, enrollment: { select: { doula: { select: { firstName: true } } } } } },
      payment: { select: { id: true, amountCents: true, installmentNumber: true, dueAt: true, paidAt: true, status: true } },
    },
  })
  // Le compte d'abord : c'est l'adresse à jour. Sinon, celle de l'appel.
  const reader = order?.user ?? proposal?.call
  const isLate = kind === 'INSTALLMENT_FAILED' || kind === 'INSTALLMENT_CONFIRM' || kind === 'REMINDER_ONE' || kind === 'REMINDER_TWO'
  const isStale = (kind === 'PROPOSAL' && (proposal?.status !== 'SENT' || proposal.expiresAt <= now))
    // Payée, ou arrêtée, entre-temps
    || (isLate && payment?.status !== 'FAILED') || (kind === 'INSTALLMENT_SOON' && payment?.status !== 'PENDING')
  const permit = !reader || isStale ? null : await maySend(db, `sale:${kind}`, { userId: order?.userId ?? proposal?.call?.userId, email: reader.email }, now)
  if (!reader || !permit) {
    await db.saleNotice.update({ where: { id }, data: { cancelledAt: now } })
    return 'skipped'
  }

  // Un jeton neuf par e-mail : la base n'en garde que l'empreinte
  const token = kind === 'PROPOSAL' ? randomToken() : undefined
  if (token) await db.proposalLink.create({ data: { tokenHash: sha256(token), proposalId: proposal!.id } })
  try {
    await send(seal(buildSaleMail({
      kind, siteUrl, token, reader, proposal, amountCents, payment,
      order: order && { id: order.id, currency: order.currency, installmentCount: order.installmentCount, offer: order.offer.translations[0]?.name ?? '', doula: order.enrollment?.doula.firstName ?? null },
    }), permit, siteUrl, `sale-${id}`))
  }
  catch (error) {
    const again = isSurelyNotSent(error) && !isRefused(error)
    logSecurity('email_failed', { reason: again ? 'sale_notice' : 'sale_notice uncertain' })
    if (isRefused(error)) await db.saleNotice.update({ where: { id }, data: { cancelledAt: now } })
    if (!again) return 'skipped'
    if (token) await db.proposalLink.deleteMany({ where: { tokenHash: sha256(token) } })
    await db.saleNotice.updateMany({ where: { id, claimedAt: now }, data: { claimedAt: null, tries: { decrement: 1 } } })
    // Sans la cause : elle peut contenir une adresse
    // eslint-disable-next-line preserve-caught-error
    throw new Error('Envoi impossible')
  }
  await db.saleNotice.updateMany({ where: { id }, data: { sentAt: new Date() } })
  return 'sent'
}
