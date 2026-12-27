import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import type { SaleNoticeKind } from '../../prisma/generated/client'
import { getSaleNumber } from '../../shared/utils/sales'
import { formatMoment, formatDay, getZoneCity } from '../../shared/utils/zones'
import type { Mail } from './mail'
import type { MailBlock } from './mail-templates'
import { buildMail, fill, hello } from './mail-templates'

export const formatMoney = (cents: number, currency: string) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100)

export interface SaleMail {
  kind: SaleNoticeKind
  siteUrl: string
  token?: string
  reader: { email: string, firstName: string, timezone: string }
  proposal: { expiresAt: Date, callDoula: { firstName: string } } | null
  order: { id: string, currency: string, installmentCount: number, offer: string, doula: string | null } | null
  payment: { id: string, amountCents: number, installmentNumber: number, dueAt: Date, paidAt: Date | null } | null
  amountCents: number | null
}

/** Objets neutres : une boîte de réception se lit parfois à plusieurs. */
export function buildSaleMail({ kind, siteUrl, token, reader, proposal, order, payment, amountCents }: SaleMail): Mail {
  const t = mails.sale[kind]
  const zone = reader.timezone
  const values = {
    name: proposal?.callDoula.firstName ?? '',
    until: proposal ? `${formatMoment(proposal.expiresAt.getTime(), zone)}, heure de ${getZoneCity(zone)}` : '',
    doula: order?.doula ?? '',
    offer: order?.offer ?? '',
    amount: order ? formatMoney(amountCents ?? payment?.amountCents ?? 0, order.currency) : '',
    day: payment ? formatDay(payment.dueAt.getTime(), zone) : '',
  }
  const space = { link: `${siteUrl}/espace/achats`, button: mails.sale.space }
  const receipt: MailBlock[] = order && payment
    ? [fill(order.installmentCount > 1 ? mails.sale.receiptPart : mails.sale.receipt, {
        ...values, number: `${getSaleNumber(order.id)}-${payment.installmentNumber}`, n: String(payment.installmentNumber), count: String(order.installmentCount),
        paid: formatDay((payment.paidAt ?? payment.dueAt).getTime(), zone),
      })]
    : []
  const blocks: Record<SaleNoticeKind, MailBlock[]> = {
    PROPOSAL: [{ link: `${siteUrl}/proposition#${token}`, button: mails.sale.PROPOSAL.button }, { note: mails.sale.PROPOSAL.secret }],
    WELCOME: [...receipt, { link: `${siteUrl}/connexion?retour=/espace/achats`, button: mails.sale.WELCOME.button }, mails.sale.WELCOME.how],
    RECEIPT: [...receipt, space],
    INSTALLMENT_SOON: [space],
    INSTALLMENT_FAILED: [space],
    INSTALLMENT_CONFIRM: [{ link: space.link, button: mails.sale.INSTALLMENT_CONFIRM.button }],
    REMINDER_ONE: [space],
    REMINDER_TWO: [space],
    SUSPENDED: [space],
    REFUNDED: [],
    PROBLEM: [],
  }
  return buildMail(reader.email, t.subject, [hello(reader.firstName), fill(t.text, values), ...blocks[kind], fill(t.end, values)])
}
