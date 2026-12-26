/**
 * Tout ce que l'application demande à un prestataire de paiement. Le reste du code ne connaît que ce fichier.
 *
 * Correspondance avec Stripe, vérifiée dans sa documentation en décembre 2026, pour l'étape 6B :
 * - createPayment : Checkout Session, mode « payment », avec `client_reference_id`, `expires_at` (30 minutes au moins) et, en
 *   trois fois, `payment_intent_data.setup_future_usage = off_session` ;
 * - readPayment : lecture de la session ou du PaymentIntent ;
 * - chargeInstallment : PaymentIntent `off_session` et `confirm`. « authentication_required » compte comme un refus : la mère
 *   revient payer elle-même ;
 * - refund : Refund, avec une clé d'idempotence ;
 * - verifyNotification : en-tête `Stripe-Signature`, horodaté, cinq minutes de tolérance.
 */
export interface NewPayment {
  /** Numéro de l'essai : clé d'idempotence, et référence rendue par le prestataire. */
  reference: string
  amountCents: number
  currency: string
  /** Écrit sur la page et le relevé. Ne dit rien d'une grossesse. */
  label: string
  /** Garder la carte pour les échéances suivantes. */
  saveMethod: boolean
  returnUrl: string
  cancelUrl: string
  expiresAt: Date
}

export interface PaymentState {
  providerId: string
  reference: string
  status: 'open' | 'paid' | 'failed' | 'expired'
  amountCents: number
  currency: string
  /** Numéro de l'argent reçu, pour un remboursement. */
  paymentRef: string | null
  /** Référence de la carte gardée. Jamais son numéro. */
  methodRef: string | null
}

export interface Notification { id: string, type: string, providerId: string }

export interface PaymentProvider {
  readonly name: string
  createPayment(payment: NewPayment): Promise<{ providerId: string, url: string }>
  /** Null : inconnu du prestataire. */
  readPayment(providerId: string): Promise<PaymentState | null>
  /** La même référence, demandée deux fois, ne débite qu'une fois et donne la même réponse. */
  chargeInstallment(charge: { reference: string, methodRef: string, amountCents: number, currency: string, label: string }): Promise<PaymentState>
  /** La même clé, demandée deux fois, ne rembourse qu'une fois. */
  refund(refund: { key: string, paymentRef: string, amountCents: number, currency: string }): Promise<{ id: string, status: 'succeeded' | 'failed' | 'pending' }>
  /** Null : signature fausse, ou trop ancienne. */
  verifyNotification(body: string, signature: string | undefined, now?: Date): Notification | null
}
