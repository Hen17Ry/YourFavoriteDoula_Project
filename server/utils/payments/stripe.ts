import Stripe from 'stripe'
import type { CardState, DisputeState, Failure, KnownRefund, Notification, PaymentProvider, PaymentState, RefundState } from './provider'

/** Figée. La changer demande de relire le journal de Stripe et de relancer « pnpm stripe:test ». */
export const API_VERSION = '2026-12-16.endive'
/** Une notification plus vieille que cinq minutes est refusée. */
const TOLERANCE_SECONDS = 5 * 60
/** Seuls événements écoutés. Même liste dans docs/stripe.md. */
export const EVENT_TYPES = [
  'checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired',
  'payment_intent.succeeded', 'payment_intent.payment_failed',
  'refund.created', 'refund.updated', 'refund.failed',
  'charge.dispute.created', 'charge.dispute.updated', 'charge.dispute.closed',
] as const
/** Marque les prélèvements automatiques. Un paiement fait sur la page se suit par sa page. */
const INSTALLMENT = 'installment'

export interface StripeOptions { secretKey: string, webhookSecret: string, isLive: boolean, httpClient?: Stripe.HttpClient }

const idOf = (value: string | { id: string } | null | undefined) => typeof value === 'string' ? value : value?.id ?? null
const secondsOf = (date: Date) => Math.floor(date.getTime() / 1000)
/** Une carte se retrouve par la cliente et le moyen de paiement. Aucun des deux n'est un numéro de carte. */
const joinRef = (customer: string | null, method: string | null) => customer && method ? `${customer}/${method}` : null
function splitRef(methodRef: string): { customer: string, method: string } {
  const [customer = '', method = ''] = methodRef.split('/')
  return { customer, method }
}
const isMissing = (error: unknown) => error instanceof Stripe.errors.StripeInvalidRequestError && error.code === 'resource_missing'
/** Null si Stripe ne connaît pas ce numéro. Toute autre erreur remonte : on réessaiera. */
async function find<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work
  }
  catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

const failureOf = (error: { code?: string | null, decline_code?: string | null } | null | undefined): Failure =>
  [error?.code, error?.decline_code].includes('authentication_required')
    ? 'AUTHENTICATION'
    : [error?.code, error?.decline_code].includes('expired_card') ? 'EXPIRED_CARD' : 'DECLINED'

const REFUND_STATUS: Record<string, RefundState['status']> = { succeeded: 'succeeded', failed: 'failed', canceled: 'failed' }
const refundOf = (refund: Stripe.Refund): RefundState => ({ id: refund.id, status: REFUND_STATUS[refund.status ?? ''] ?? 'pending' })

const DISPUTE_STATUS: Record<string, DisputeState['status']> = {
  warning_needs_response: 'INQUIRY', warning_under_review: 'INQUIRY', warning_closed: 'CLOSED', prevented: 'CLOSED',
  needs_response: 'NEEDS_RESPONSE', appeal_needs_response: 'NEEDS_RESPONSE', under_review: 'UNDER_REVIEW', appeal_under_review: 'UNDER_REVIEW',
  won: 'WON', lost: 'LOST',
}

export function disputeOf({ id, payment_intent, status, amount, currency, evidence_details: { due_by: due } }: Stripe.Dispute): DisputeState {
  return { id, paymentRef: idOf(payment_intent), status: DISPUTE_STATUS[status] ?? 'UNDER_REVIEW', amountCents: amount, currency: currency.toUpperCase(), dueAt: due ? new Date(due * 1000) : null }
}

function chargeState(intent: Stripe.PaymentIntent): PaymentState {
  const status = intent.status === 'succeeded' ? 'paid' : intent.status === 'processing' ? 'open' : 'failed'
  return {
    providerId: intent.id, reference: intent.metadata.reference ?? '', status, amountCents: intent.amount, currency: intent.currency.toUpperCase(),
    paymentRef: status === 'paid' ? intent.id : null, methodRef: null,
    // « requires_action » : la banque attend la mère, qui n'est pas là
    ...status === 'failed' && { failure: intent.status === 'requires_action' ? 'AUTHENTICATION' as const : failureOf(intent.last_payment_error) },
  }
}

/** Ce qu'un événement demande de relire. Son contenu n'est ni gardé ni cru. */
function toNotification({ id, type, data }: Stripe.Event): Notification {
  const object = data.object as { id?: string, mode?: string, metadata?: Record<string, string> | null }
  const kind = !(EVENT_TYPES as readonly string[]).includes(type) || !object.id
    ? null
    : type.startsWith('refund.')
      ? 'refund'
      : type.startsWith('charge.dispute.')
        ? 'dispute'
        : type.startsWith('payment_intent.')
          ? object.metadata?.kind === INSTALLMENT ? 'payment' : null
          : object.mode === 'setup' ? 'card' : object.mode === 'payment' ? 'payment' : null
  return { id, type, subject: kind ? `${kind}:${object.id}` : '' }
}

/**
 * Stripe. Seul fichier qui l'appelle. La carte se donne sur sa page : ni notre serveur, ni notre base ne la voient. Il reçoit un
 * e-mail, un montant et un numéro neutre, jamais un mot sur une grossesse.
 */
export function createStripe({ secretKey, webhookSecret, isLive, httpClient }: StripeOptions): PaymentProvider {
  const stripe = new Stripe(secretKey, { apiVersion: API_VERSION, timeout: 15_000, maxNetworkRetries: 2, telemetry: false, httpClient })
  /** Un objet réel sur un site de test, ou l'inverse : comme inconnu. */
  const sameMode = <T extends { livemode: boolean }>(object: T | null) => object?.livemode === isLive ? object : null
  /** La carte seule : Link garderait l'adresse et le téléphone pour d'autres sites. */
  const page = { locale: 'fr', allowed_payment_method_types: ['card'], wallet_options: { link: { display: 'never' } } } satisfies Partial<Stripe.Checkout.SessionCreateParams>
  const open = async (params: Stripe.Checkout.SessionCreateParams, key: string) => {
    const session = await stripe.checkout.sessions.create({ ...page, ...params }, { idempotencyKey: `page-${key}` })
    if (!session.url || session.livemode !== isLive) throw new Error('Page de paiement refusée')
    return { providerId: session.id, url: session.url }
  }

  /** La cliente a trois échéances au plus : cent lignes suffisent toujours. */
  const findCharge: PaymentProvider['findCharge'] = async ({ reference, methodRef }) => {
    const known = await find(stripe.paymentIntents.list({ customer: splitRef(methodRef).customer, limit: 100 }))
    const intent = known?.data.find(({ metadata }) => metadata.reference === reference && metadata.kind === INSTALLMENT)
    return intent ? chargeState(intent) : null
  }

  return {
    name: 'stripe',
    signatureHeader: 'stripe-signature',
    createPayment: ({ reference, amountCents, currency, label, email, saveMethod, methodRef, returnUrl, cancelUrl, expiresAt }) => open({
      // Sans cette ligne, Stripe convertit le prix dans la monnaie du pays : elle ne verrait plus le montant de sa proposition
      adaptive_pricing: { enabled: false },
      mode: 'payment', submit_type: 'pay', client_reference_id: reference, metadata: { reference },
      line_items: [{ quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: amountCents, product_data: { name: label } } }],
      payment_intent_data: { description: label, metadata: { reference }, ...saveMethod && { setup_future_usage: 'off_session' } },
      ...methodRef ? { customer: splitRef(methodRef).customer } : { customer_creation: saveMethod ? 'always' : 'if_required', ...email && { customer_email: email } },
      success_url: returnUrl, cancel_url: cancelUrl, expires_at: secondsOf(expiresAt),
    }, reference),

    async readPayment(providerId) {
      if (providerId.startsWith('pi_')) {
        const intent = sameMode(await find(stripe.paymentIntents.retrieve(providerId)))
        return intent?.metadata.kind === INSTALLMENT ? chargeState(intent) : null
      }
      const session = sameMode(await find(stripe.checkout.sessions.retrieve(providerId, { expand: ['payment_intent'] })))
      if (session?.mode !== 'payment') return null
      const intent = session.payment_intent as Stripe.PaymentIntent | null
      const isPaid = session.status === 'complete' && session.payment_status === 'paid'
      return {
        providerId, reference: session.client_reference_id ?? '', status: isPaid ? 'paid' : session.status === 'expired' ? 'expired' : 'open',
        amountCents: session.amount_total ?? 0, currency: (session.currency ?? '').toUpperCase(), paymentRef: isPaid ? idOf(intent) : null,
        methodRef: isPaid && intent?.setup_future_usage === 'off_session' ? joinRef(idOf(session.customer), idOf(intent.payment_method)) : null,
      }
    },

    findCharge,
    async chargeInstallment({ reference, methodRef, amountCents, currency, label }) {
      const { customer, method } = splitRef(methodRef)
      const refused: PaymentState = { providerId: null, reference, status: 'failed', amountCents, currency, paymentRef: null, methodRef: null, failure: 'DECLINED' }
      // Stripe oublie une clé d'idempotence après un jour : on cherche d'abord si ce prélèvement existe déjà
      const old = await findCharge({ reference, methodRef })
      if (old) return old
      try {
        const intent = await stripe.paymentIntents.create({
          amount: amountCents, currency: currency.toLowerCase(), customer, payment_method: method, allowed_payment_method_types: ['card'], off_session: true, confirm: true,
          description: label, metadata: { reference, kind: INSTALLMENT },
        }, { idempotencyKey: `charge-${reference}` })
        return await close(intent)
      }
      catch (error) {
        if (error instanceof Stripe.errors.StripeCardError) {
          const failed: PaymentState = { ...refused, providerId: error.payment_intent?.id ?? null, failure: failureOf(error) }
          if (error.payment_intent) await close(error.payment_intent)
          return failed
        }
        // La carte ou la cliente n'existe plus chez Stripe : réessayer ne servirait à rien
        if (isMissing(error)) return refused
        throw error
      }
      /** Refusé : fermé pour de bon. La mère paiera sur une nouvelle page, jamais deux fois. */
      async function close(intent: Stripe.PaymentIntent): Promise<PaymentState> {
        const state = chargeState(intent)
        if (state.status === 'failed' && intent.status !== 'canceled') await stripe.paymentIntents.cancel(intent.id).catch(() => {})
        return state
      }
    },

    createCardPage: ({ reference, methodRef, currency, returnUrl, cancelUrl, expiresAt }) => open({
      mode: 'setup', client_reference_id: reference, metadata: { reference }, currency: currency.toLowerCase(), customer: splitRef(methodRef).customer,
      success_url: returnUrl, cancel_url: cancelUrl, expires_at: secondsOf(expiresAt),
    }, reference),

    async readCard(providerId): Promise<CardState | null> {
      const session = sameMode(await find(stripe.checkout.sessions.retrieve(providerId, { expand: ['setup_intent'] })))
      if (session?.mode !== 'setup') return null
      const setup = session.setup_intent as Stripe.SetupIntent | null
      const isDone = session.status === 'complete' && setup?.status === 'succeeded'
      return { reference: session.client_reference_id ?? '', status: isDone ? 'done' : session.status === 'expired' ? 'expired' : 'open', methodRef: isDone ? joinRef(idOf(session.customer), idOf(setup.payment_method)) : null }
    },

    async forgetCard(methodRef) {
      const { customer, method } = splitRef(methodRef)
      const card = await find(stripe.paymentMethods.retrieve(method))
      if (card?.customer) await stripe.paymentMethods.detach(method)
      // Plus aucune carte : la cliente disparaît aussi de chez Stripe, avec son e-mail
      const left = await find(stripe.customers.listPaymentMethods(customer, { limit: 1 }))
      if (left?.data.length === 0) await find(stripe.customers.del(customer))
    },

    async refund({ key, paymentRef, amountCents, knownId }) {
      if (knownId) return refundOf(await stripe.refunds.retrieve(knownId))
      // Même précaution que pour un prélèvement : la clé ne protège qu'un jour
      const old = (await stripe.refunds.list({ payment_intent: paymentRef, limit: 100 })).data.find(({ metadata }) => metadata?.reference === key)
      if (old) return refundOf(old)
      try {
        return refundOf(await stripe.refunds.create({ payment_intent: paymentRef, amount: amountCents, metadata: { reference: key } }, { idempotencyKey: `refund-${key}` }))
      }
      catch (error) {
        // Refus net : déjà remboursé ailleurs, contesté, ou trop grand
        if (error instanceof Stripe.errors.StripeInvalidRequestError) return { id: null, status: 'failed' }
        throw error
      }
    },

    async readRefund(id): Promise<KnownRefund | null> {
      const refund = await find(stripe.refunds.retrieve(id))
      return refund && { ...refundOf(refund), reference: refund.metadata?.reference ?? null, paymentRef: idOf(refund.payment_intent) }
    },

    async readDispute(id) {
      const dispute = sameMode(await find(stripe.disputes.retrieve(id)))
      return dispute && disputeOf(dispute)
    },

    async listNotifications(since) {
      const events = await stripe.events.list({ created: { gte: secondsOf(since) }, types: [...EVENT_TYPES], limit: 100 }).autoPagingToArray({ limit: 1000 })
      return events.filter(event => event.livemode === isLive).map(toNotification).filter(({ subject }) => subject)
    },

    verifyNotification(body, signature, now = new Date()) {
      if (!signature) return null
      try {
        const event = stripe.webhooks.constructEvent(body, signature, webhookSecret, TOLERANCE_SECONDS, undefined, now.getTime())
        return event.livemode === isLive ? toNotification(event) : null
      }
      catch {
        return null
      }
    },
  }
}
