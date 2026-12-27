/**
 * Tout ce que l'application demande à un prestataire de paiement. Le reste du code ne connaît que ce fichier.
 * Deux prestataires : `simulated.ts`, sur cette machine, et `stripe.ts`. Fonctionnement : docs/stripe.md.
 */
export interface NewPayment {
  /** Numéro de l'essai : clé d'idempotence, et référence rendue par le prestataire. */
  reference: string
  amountCents: number
  currency: string
  /** Écrit sur la page de paiement. Ne dit rien d'une grossesse. */
  label: string
  /** Pour le reçu et la page de paiement. Seule donnée personnelle transmise. */
  email: string | null
  /** Garder la carte pour les échéances suivantes. */
  saveMethod: boolean
  /** Carte déjà gardée pour cette vente : la nouvelle la remplace, chez la même cliente. */
  methodRef: string | null
  returnUrl: string
  cancelUrl: string
  expiresAt: Date
}

/** Pourquoi un prélèvement n'est pas passé. `AUTHENTICATION` : la banque veut que la mère confirme elle-même. */
export type Failure = 'AUTHENTICATION' | 'EXPIRED_CARD' | 'DECLINED'

export interface PaymentState {
  /** Null : le prestataire a refusé avant de créer quoi que ce soit. */
  providerId: string | null
  reference: string
  status: 'open' | 'paid' | 'failed' | 'expired'
  amountCents: number
  currency: string
  /** Numéro de l'argent reçu, pour un remboursement. */
  paymentRef: string | null
  /** Référence de la carte gardée. Jamais son numéro. */
  methodRef: string | null
  failure?: Failure
}

export interface CardState { reference: string, status: 'open' | 'done' | 'expired', methodRef: string | null }
export interface RefundState { id: string | null, status: 'succeeded' | 'failed' | 'pending' }
/** `reference` : la clé donnée par refund(). Null : fait chez le prestataire, sans passer par l'application. */
export interface KnownRefund extends RefundState { reference: string | null, paymentRef: string | null }
export interface DisputeState {
  id: string
  paymentRef: string | null
  status: 'INQUIRY' | 'NEEDS_RESPONSE' | 'UNDER_REVIEW' | 'WON' | 'LOST' | 'CLOSED'
  amountCents: number
  currency: string
  dueAt: Date | null
}

/** `subject` : ce qu'il faut relire, « payment:… », « card:… », « refund:… » ou « dispute:… ». Vide : rien à faire. */
export interface Notification { id: string, type: string, subject: string }

export interface PaymentProvider {
  readonly name: string
  /** En-tête qui porte la signature d'une notification. */
  readonly signatureHeader: string
  createPayment(payment: NewPayment): Promise<{ providerId: string, url: string }>
  /** Null : inconnu du prestataire. */
  readPayment(providerId: string): Promise<PaymentState | null>
  /** La même référence, demandée deux fois, même des jours après, ne débite qu'une fois et donne la même réponse. */
  chargeInstallment(charge: { reference: string, methodRef: string, amountCents: number, currency: string, label: string }): Promise<PaymentState>
  /** Ce prélèvement est-il déjà parti ? Null : le prestataire ne l'a jamais vu. Ne débite jamais. */
  findCharge(charge: { reference: string, methodRef: string }): Promise<PaymentState | null>
  /** Page où la mère donne une autre carte. Aucun argent ne bouge. */
  createCardPage(page: Pick<NewPayment, 'reference' | 'currency' | 'returnUrl' | 'cancelUrl' | 'expiresAt'> & { methodRef: string }): Promise<{ providerId: string, url: string }>
  readCard(providerId: string): Promise<CardState | null>
  /** Efface une carte gardée. Déjà effacée : rien ne se passe. */
  forgetCard(methodRef: string): Promise<void>
  /** La même clé, demandée deux fois, même des jours après, ne rembourse qu'une fois. `knownId` : déjà créé, à relire seulement. */
  refund(refund: { key: string, paymentRef: string, amountCents: number, currency: string, knownId: string | null }): Promise<RefundState>
  readRefund(id: string): Promise<KnownRefund | null>
  readDispute(id: string): Promise<DisputeState | null>
  /** Événements récents, pour retrouver ceux qui ne sont jamais arrivés. */
  listNotifications(since: Date): Promise<Notification[]>
  /** Null : signature fausse, trop ancienne, ou d'un autre mode que ce site. */
  verifyNotification(body: string, signature: string | undefined, now?: Date): Notification | null
}
