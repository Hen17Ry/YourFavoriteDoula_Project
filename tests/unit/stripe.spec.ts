import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import type { NewPayment } from '../../server/utils/payments/provider'
import { API_VERSION, createStripe, EVENT_TYPES } from '../../server/utils/payments/stripe'
import { createFakeStripe, FAKE_KEY, FAKE_SECRET, signEvent } from '../fake-stripe'

const payment = (more: Partial<NewPayment> = {}): NewPayment => ({
  reference: randomUUID(), amountCents: 14900, currency: 'EUR', label: 'YFD-0123ABCD', email: 'nina@example.com', saveMethod: false, methodRef: null,
  returnUrl: 'https://exemple.fr/ok', cancelUrl: 'https://exemple.fr/non', expiresAt: new Date(Date.now() + 32 * 60_000), ...more,
})
/** Une carte gardée, comme après un premier paiement sur trois. */
async function keepCard(fake = createFakeStripe()) {
  const { providerId } = await fake.provider.createPayment(payment({ saveMethod: true }))
  fake.complete(providerId)
  const { methodRef } = (await fake.provider.readPayment(providerId))!
  const charge = { reference: randomUUID(), methodRef: methodRef!, amountCents: 4967, currency: 'EUR', label: 'YFD-0123ABCD' }
  return { fake, methodRef: methodRef!, charge, charged: () => fake.calls.filter(({ method, path }) => method === 'POST' && path === '/v1/payment_intents').length }
}

describe('page de paiement', () => {
  it('Stripe ne reçoit que l\'e-mail, le montant et une référence', async () => {
    const { provider, calls } = createFakeStripe(), asked = payment()
    const { providerId, url } = await provider.createPayment(asked)
    expect(url).toContain(providerId)
    const { body, key } = calls[0]!
    expect(key).toBe(`page-${asked.reference}`)
    expect(body).toEqual({
      'adaptive_pricing[enabled]': 'false', 'locale': 'fr', 'allowed_payment_method_types[0]': 'card', 'wallet_options[link][display]': 'never', 'mode': 'payment', 'submit_type': 'pay', 'client_reference_id': asked.reference, 'metadata[reference]': asked.reference,
      'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'eur', 'line_items[0][price_data][unit_amount]': '14900', 'line_items[0][price_data][product_data][name]': 'YFD-0123ABCD',
      'payment_intent_data[description]': 'YFD-0123ABCD', 'payment_intent_data[metadata][reference]': asked.reference, 'customer_creation': 'if_required', 'customer_email': 'nina@example.com',
      'success_url': asked.returnUrl, 'cancel_url': asked.cancelUrl, 'expires_at': String(Math.floor(asked.expiresAt.getTime() / 1000)),
    })
  })

  it('en une fois, la carte n\'est pas gardée ; en trois fois, elle l\'est', async () => {
    const { provider, calls, complete } = createFakeStripe()
    const once = await provider.createPayment(payment()), thrice = await provider.createPayment(payment({ saveMethod: true }))
    expect(calls[0]!.body).not.toHaveProperty('payment_intent_data[setup_future_usage]')
    expect(calls[1]!.body).toMatchObject({ 'payment_intent_data[setup_future_usage]': 'off_session', 'customer_creation': 'always' })
    for (const { providerId } of [once, thrice]) complete(providerId)
    expect((await provider.readPayment(once.providerId))!.methodRef).toBeNull()
    expect((await provider.readPayment(thrice.providerId))!.methodRef).toMatch(/^cus_\w+\/pm_\w+$/)
  })

  it('ouverte, payée ou inconnue : lue chez Stripe', async () => {
    const { provider, complete, table } = createFakeStripe(), asked = payment()
    const { providerId } = await provider.createPayment(asked)
    expect(await provider.readPayment(providerId)).toMatchObject({ status: 'open', paymentRef: null })
    const { intent } = complete(providerId)
    expect(await provider.readPayment(providerId)).toMatchObject({ status: 'paid', reference: asked.reference, amountCents: 14900, currency: 'EUR', paymentRef: intent })
    expect(await provider.readPayment('cs_test_inconnue')).toBeNull()
    table('sessions').get(providerId)!.livemode = true
    expect(await provider.readPayment(providerId), 'argent réel sur un site de test').toBeNull()
  })
})

describe('prélèvement', () => {
  it('demandé deux fois, même des jours après : débité une fois', async () => {
    const { fake, charge, charged } = await keepCard()
    const first = await fake.provider.chargeInstallment(charge)
    expect(first).toMatchObject({ status: 'paid', amountCents: 4967, reference: charge.reference })
    fake.state.forgetKeys = true
    expect(await fake.provider.chargeInstallment(charge)).toEqual(first)
    expect(charged()).toBe(1)
  })

  it('réponse perdue après le débit : la reprise retrouve le même prélèvement', async () => {
    const { fake, charge } = await keepCard()
    fake.state.cutAfterCharge = true
    await expect(fake.provider.chargeInstallment(charge)).rejects.toThrow()
    fake.state.cutAfterCharge = false
    fake.state.forgetKeys = true
    expect((await fake.provider.chargeInstallment(charge)).status).toBe('paid')
    expect([...fake.table('payment_intents').values()].filter(({ metadata }) => (metadata as { reference: string }).reference === charge.reference)).toHaveLength(1)
  })

  it('refus : la raison est comprise, et le prélèvement est fermé pour de bon', async () => {
    for (const [bank, failure] of [['card_declined', 'DECLINED'], ['expired_card', 'EXPIRED_CARD'], ['authentication_required', 'AUTHENTICATION']] as const) {
      const { fake, charge, charged } = await keepCard()
      fake.state.bank = bank
      const state = await fake.provider.chargeInstallment(charge)
      expect(state, bank).toMatchObject({ status: 'failed', failure, paymentRef: null })
      expect(fake.table('payment_intents').get(state.providerId!)!.status, bank).toBe('canceled')
      // La carte marche à nouveau : la même demande ne débite pas dans le dos de la mère
      fake.state.bank = 'ok'
      expect((await fake.provider.chargeInstallment(charge)).status, bank).toBe('failed')
      expect(charged(), bank).toBe(1)
    }
  })

  it('carte ou cliente effacée : refusé, sans erreur ; réseau coupé : erreur, donc repris plus tard', async () => {
    const { fake, charge, methodRef } = await keepCard()
    expect(await fake.provider.chargeInstallment({ ...charge, methodRef: 'cus_x/pm_x' })).toMatchObject({ status: 'failed', providerId: null })
    await fake.provider.forgetCard(methodRef)
    expect(fake.table('customers').size, 'son e-mail part aussi').toBe(0)
    await fake.provider.forgetCard(methodRef)
    expect(await fake.provider.chargeInstallment(charge)).toMatchObject({ status: 'failed', providerId: null })
    fake.state.isDown = true
    await expect(fake.provider.chargeInstallment(charge)).rejects.toThrow()
  }, 20_000)
})

it('changer de carte : même cliente, aucun montant', async () => {
  const { fake, methodRef } = await keepCard(), { provider, calls, complete } = fake, asked = payment({ methodRef })
  const { providerId } = await provider.createCardPage({ ...asked, methodRef })
  expect(calls.at(-1)!.body).toMatchObject({ mode: 'setup', customer: methodRef.split('/')[0], currency: 'eur' })
  expect(JSON.stringify(calls.at(-1)!.body)).not.toMatch(/amount|nina/)
  expect(await provider.readCard(providerId)).toMatchObject({ status: 'open', methodRef: null })
  const { card } = complete(providerId)
  expect(await provider.readCard(providerId)).toEqual({ reference: asked.reference, status: 'done', methodRef: `${methodRef.split('/')[0]}/${card}` })
  // L'ancienne carte s'efface, la cliente reste
  await provider.forgetCard(methodRef)
  expect(fake.table('customers').size).toBe(1)
  expect(await provider.readPayment(providerId)).toBeNull()
})

it('remboursement : une seule fois par clé, même des jours après, et relu s\'il est déjà créé', async () => {
  const { provider, state, table } = createFakeStripe(), ask = { key: randomUUID(), paymentRef: 'pi_x', amountCents: 5000, currency: 'EUR', knownId: null }
  state.refund = 'pending'
  const first = await provider.refund(ask)
  expect(first.status).toBe('pending')
  state.forgetKeys = true
  expect(await provider.refund(ask)).toEqual(first)
  table('refunds').get(first.id!)!.status = 'succeeded'
  expect(await provider.refund({ ...ask, knownId: first.id })).toEqual({ id: first.id, status: 'succeeded' })
  expect(table('refunds').size).toBe(1)
  expect(await provider.readRefund(first.id!)).toEqual({ id: first.id, status: 'succeeded', reference: ask.key, paymentRef: 'pi_x' })
})

describe('événements', () => {
  const { provider } = createFakeStripe(), session = { id: 'cs_test_1', object: 'checkout.session', mode: 'payment' }
  it('signature fausse, contenu changé, trop ancien, autre mode : refusé', () => {
    const now = new Date(), { body, signature, id } = signEvent('checkout.session.completed', session, { at: now })
    expect(provider.verifyNotification(body, signature, now)).toEqual({ id, type: 'checkout.session.completed', subject: 'payment:cs_test_1' })
    expect(provider.verifyNotification(body, signature, new Date(now.getTime() + 4 * 60_000))).not.toBeNull()
    expect(provider.verifyNotification(body, signature, new Date(now.getTime() + 6 * 60_000)), 'trop ancien').toBeNull()
    expect(provider.verifyNotification(body.replace('cs_test_1', 'cs_test_2'), signature, now)).toBeNull()
    for (const bad of [undefined, '', 't=1,v1=', signature.replace(/v1=.{4}/, 'v1=0000')]) expect(provider.verifyNotification(body, bad, now), String(bad)).toBeNull()
    const other = signEvent('checkout.session.completed', session, { secret: `${FAKE_SECRET}x` })
    expect(provider.verifyNotification(other.body, other.signature)).toBeNull()
    const live = signEvent('checkout.session.completed', session, { livemode: true })
    expect(provider.verifyNotification(live.body, live.signature), 'argent réel').toBeNull()
  })

  it('dit quoi relire, et ignore ce qui ne nous concerne pas', () => {
    const subject = (type: string, object: object) => {
      const { body, signature } = signEvent(type, object)
      return provider.verifyNotification(body, signature)!.subject
    }
    expect(subject('checkout.session.completed', { ...session, mode: 'setup' })).toBe('card:cs_test_1')
    expect(subject('payment_intent.succeeded', { id: 'pi_1', metadata: { kind: 'installment' } })).toBe('payment:pi_1')
    // Une carte refusée sur la page de paiement : la page reste ouverte, rien n'est perdu
    expect(subject('payment_intent.payment_failed', { id: 'pi_1', metadata: { reference: 'x' } })).toBe('')
    expect(subject('refund.updated', { id: 're_1' })).toBe('refund:re_1')
    expect(subject('charge.dispute.created', { id: 'du_1' })).toBe('dispute:du_1')
    for (const type of ['customer.created', 'invoice.paid', 'charge.succeeded']) expect(subject(type, { id: 'x_1' }), type).toBe('')
  })
})

it('un seul fichier appelle Stripe, version figée, événements documentés', async () => {
  const doc = await readFile('docs/stripe.md', 'utf8')
  expect(doc).toContain(API_VERSION)
  for (const type of EVENT_TYPES) expect(doc, type).toContain(`\`${type}\``)
  expect(createStripe({ secretKey: FAKE_KEY, webhookSecret: FAKE_SECRET, isLive: false }).name).toBe('stripe')
  const { glob } = await import('node:fs/promises')
  for await (const file of glob(['server/**/*.ts', 'app/**/*.{ts,vue}', 'worker/**/*.ts', 'shared/**/*.ts'])) {
    if (file.endsWith('payments/stripe.ts')) continue
    expect(await readFile(file, 'utf8'), file).not.toMatch(/from 'stripe'|api\.stripe\.com/)
  }
})
