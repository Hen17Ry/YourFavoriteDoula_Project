// Sans Zod : ce fichier arrive dans les pages, et Zod essaie d'y évaluer du code, ce que la CSP refuse.
const DAY = 24 * 60 * 60_000
/** Une proposition se paie pendant sept jours. */
export const PROPOSAL_DAYS = 7
/** Place gardée pendant le paiement. C'est aussi la durée la plus courte d'une page Stripe Checkout. */
export const HOLD_MINUTES = 30
/** Échéances d'un paiement en trois fois : le jour de l'achat, puis 30 et 60 jours après. */
export const INSTALLMENT_DAYS = [0, 30, 60] as const
/** Un prélèvement est annoncé trois jours avant. */
export const NOTICE_DAYS = 3
/** Après un échec : deux rappels, puis le programme est suspendu. */
export const REMINDER_DAYS = [3, 6] as const
export const GRACE_DAYS = 7

/**
 * Versions des conditions de vente et de la charte. Si un texte de i18n/pages change, la version change aussi : c'est la
 * preuve de ce que la personne a accepté. tests/unit/sales.spec.ts le vérifie.
 */
export const TERMS_VERSION = 'vente-1'
export const CHARTER_VERSION = 'charte-1'

/** Partage exact, au centime : les premières échéances portent le reste. 149 € donne 49,67 + 49,67 + 49,66. */
export function splitAmount(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count)
  return Array.from({ length: count }, (_, index) => base + (index < totalCents - base * count ? 1 : 0))
}

export interface Installment { amountCents: number, dueAt: Date }
export const getSchedule = (totalCents: number, count: number, from: Date): Installment[] =>
  splitAmount(totalCents, count).map((amountCents, index) => ({ amountCents, dueAt: new Date(from.getTime() + INSTALLMENT_DAYS[index]! * DAY) }))

export const REFUND_REASONS = ['REQUESTED', 'COHORT_FULL', 'PAYMENT_ERROR', 'GOODWILL', 'OTHER'] as const
export const SALE_STATES = ['sent', 'paid', 'late', 'refunded', 'expired', 'cancelled'] as const
export type SaleState = typeof SALE_STATES[number]

/** Numéro court, écrit sur le reçu et chez le prestataire. Neutre. */
export const getSaleNumber = (id: string) => `YFD-${id.replaceAll('-', '').slice(-8).toUpperCase()}`
