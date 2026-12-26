import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import type { Redis } from 'ioredis'
import { randomToken } from '../crypto'
import { isLocalSite } from '../env'
import type { NewPayment, PaymentProvider, PaymentState } from './provider'

/**
 * Faux prestataire, pour cette machine seulement. Il garde ses paiements dans Redis, à part de la base : comme un vrai, il
 * sait des choses que l'application doit lui demander. Aucun numéro de carte n'existe, même inventé.
 */
export const SIGNATURE_HEADER = 'payment-signature'
/** Une notification plus vieille que cinq minutes est refusée, comme chez Stripe. */
const TOLERANCE = 5 * 60_000
const KEEP = 200 * 24 * 60 * 60

export interface Page extends PaymentState { label: string, saveMethod: boolean, returnUrl: string, cancelUrl: string, expiresAt: number }
type Stored = PaymentState & Partial<Page>

const pageKey = (id: string) => `testpay:payment:${id}`
const cardKey = (id: string) => `testpay:card:${id}`

/** À appeler partout où le faux prestataire peut agir. */
export function assertSimulationAllowed(appUrl: string): void {
  if (!isLocalSite(appUrl)) throw new Error('Paiement simulé refusé : ce site n\'est pas sur cette machine.')
}

export function createSimulated(redis: Redis, { APP_URL, AUTH_KEY }: { APP_URL: string, AUTH_KEY: string }): PaymentProvider {
  assertSimulationAllowed(APP_URL)
  const write = (state: Stored) => redis.set(pageKey(state.providerId), JSON.stringify(state), 'EX', KEEP)
  return {
    name: 'simulated',
    async createPayment({ reference, expiresAt, ...payment }: NewPayment) {
      const known = await redis.get(`testpay:reference:${reference}`)
      const providerId = known ?? `test_page_${randomToken()}`
      if (!known) {
        await write({ ...payment, providerId, reference, status: 'open', paymentRef: null, methodRef: null, expiresAt: expiresAt.getTime() })
        await redis.set(`testpay:reference:${reference}`, providerId, 'EX', KEEP)
      }
      return { providerId, url: `${APP_URL}/paiement-test#${providerId}` }
    },
    async readPayment(providerId) {
      const page = await readPage(redis, providerId)
      if (!page) return null
      const { reference, status, amountCents, currency, paymentRef, methodRef } = page
      return { providerId, reference, status, amountCents, currency, paymentRef, methodRef }
    },
    async chargeInstallment({ reference, methodRef, amountCents, currency }) {
      const known = await redis.get(`testpay:reference:${reference}`)
      if (known) return (await this.readPayment(known))!
      const card = await redis.get(cardKey(methodRef))
      const isPaid = card === 'ok'
      const providerId = `test_charge_${randomToken()}`
      const state: PaymentState = { providerId, reference, status: isPaid ? 'paid' : 'failed', amountCents, currency, paymentRef: isPaid ? `test_money_${randomToken()}` : null, methodRef }
      await write(state)
      await redis.set(`testpay:reference:${reference}`, providerId, 'EX', KEEP)
      return state
    },
    async refund({ key }) {
      const id = `test_refund_${randomToken()}`
      const known = await redis.set(`testpay:refund:${key}`, id, 'EX', KEEP, 'NX') ? id : await redis.get(`testpay:refund:${key}`)
      return { id: known!, status: 'succeeded' }
    },
    verifyNotification: (body, signature, now = new Date()) => {
      const [, time, mark] = signature?.match(/^t=(\d{10,13}),v1=([0-9a-f]{64})$/) ?? []
      if (!time || !mark || Math.abs(now.getTime() - Number(time)) > TOLERANCE) return null
      if (!timingSafeEqual(Buffer.from(mark, 'hex'), Buffer.from(sign(AUTH_KEY, body, time), 'hex'))) return null
      try {
        const { id, type, providerId } = JSON.parse(body) as Record<string, unknown>
        return typeof id === 'string' && typeof type === 'string' && typeof providerId === 'string' && [id, type, providerId].every(value => value.length < 200) ? { id, type, providerId } : null
      }
      catch {
        return null
      }
    },
  }
}

/** Clé à part, tirée de AUTH_KEY : la signature ne sert à rien d'autre. */
const sign = (secret: string, body: string, time: string) =>
  createHmac('sha256', Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'base64'), '', 'paiement-simule', 32))).update(`${time}.${body}`).digest('hex')

/** Écrit une notification signée, comme le ferait le prestataire. */
export function buildNotification(secret: string, providerId: string, id = `test_event_${randomToken()}`, now = new Date()) {
  const body = JSON.stringify({ id, type: 'payment.updated', providerId })
  const time = String(now.getTime())
  return { body, signature: `t=${time},v1=${sign(secret, body, time)}` }
}

export async function readPage(redis: Redis, providerId: string): Promise<Page | null> {
  if (!/^test_(?:page|charge)_[\w-]{43}$/.test(providerId)) return null
  const value = await redis.get(pageKey(providerId))
  if (!value) return null
  const page = JSON.parse(value) as Page
  return page.status === 'open' && page.expiresAt <= Date.now() ? { ...page, status: 'expired' } : page
}

/** Le paiement réussit sur la page de test. `nextFails` : les prélèvements suivants seront refusés. */
export async function payPage(redis: Redis, providerId: string, { nextFails = false } = {}): Promise<boolean> {
  const page = await readPage(redis, providerId)
  // Deux clics en même temps : un seul paie
  if (page?.status !== 'open' || !await redis.set(`testpay:paid:${providerId}`, '1', 'EX', KEEP, 'NX')) return false
  const methodRef = page.saveMethod ? `test_card_${randomToken()}` : null
  if (methodRef) await redis.set(cardKey(methodRef), nextFails ? 'refused' : 'ok', 'EX', KEEP)
  await redis.set(pageKey(providerId), JSON.stringify({ ...page, status: 'paid', paymentRef: `test_money_${randomToken()}`, methodRef }), 'EX', KEEP)
  return true
}
