import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import type { Frame, Page } from '@playwright/test'
import Stripe from 'stripe'
import { API_VERSION, createStripe, disputeOf } from '../server/utils/payments/stripe'
import { closePrisma, usePrisma } from '../server/utils/prisma'

/**
 * Essaie notre code dans le vrai bac à sable de Stripe, avec les cartes de test officielles : pnpm stripe:test
 * Jamais dans les tests ordinaires : il faut Internet et une clé de test. Marche à suivre : docs/stripe.md.
 */
const CARDS = { ok: '4242424242424242', refused: '4000000000000002', expired: '4000000000000069', bank: '4000002760003184' }
const LABEL = 'YFD-00000000', EUR = { currency: 'EUR', label: LABEL }
const SITE = 'https://example.com'
const key = process.env.STRIPE_SECRET_KEY ?? ''
let failures = 0

/** Une ligne par essai. Jamais le message d'erreur de Stripe : il peut répéter une partie de la clé. */
async function check(name: string, work: () => Promise<boolean>): Promise<void> {
  let result = 'non'
  try {
    if (await work()) result = 'oui'
  }
  catch (error) {
    const { type, code } = error as { type?: string, code?: string }
    result = `non (${[error instanceof Error ? error.name : 'erreur', type, code].filter(Boolean).join(', ')})`
  }
  if (result !== 'oui') failures++
  console.log(`${result === 'oui' ? 'OK    ' : 'ÉCHEC '} ${name}${result === 'oui' ? '' : ` : ${result}`}`)
}
async function until(work: () => Promise<boolean>, seconds = 45): Promise<boolean> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise(done => setTimeout(done, 1500))) if (await work()) return true
  return false
}

/** Le cadre de la page qui contient cet élément. Stripe met ses champs dans un cadre à part. */
async function frameWith(page: Page, selector: string, seconds = 30): Promise<Frame> {
  let found: Frame | undefined
  await until(async () => {
    for (const frame of page.frames()) if (await frame.locator(selector).first().isVisible().catch(() => false)) found = frame
    return Boolean(found)
  }, seconds)
  if (!found) throw new Error('Élément absent de la page de Stripe')
  return found
}

/** Remplit la page hébergée par Stripe, comme une cliente. */
async function fill(page: Page, card: string): Promise<Frame> {
  const frame = await frameWith(page, '#payment-numberInput')
  for (const [id, value] of [['number', card], ['expiry', '1234'], ['cvc', '123'], ['name', 'Carte de test']] as const) {
    const input = frame.locator(`#payment-${id}Input`)
    await input.click()
    await input.fill('')
    await input.pressSequentially(value, { delay: 20 })
  }
  await frame.getByTestId('payment-form-submit-button').click()
  return frame
}

async function main(): Promise<void> {
  if (!/^[a-z]+_test_/.test(key)) throw new Error('Il faut une clé de bac à sable dans STRIPE_SECRET_KEY. Une vraie clé est refusée ici.')
  const since = new Date(Date.now() - 60_000)
  const provider = createStripe({ secretKey: key, webhookSecret: 'inutile-ici', isLive: false })
  const stripe = new Stripe(key, { apiVersion: API_VERSION, telemetry: false })
  const ask = (amountCents: number, more = {}) => ({ ...EUR, reference: randomUUID(), amountCents, email: 'test@example.com', saveMethod: false, methodRef: null, returnUrl: `${SITE}/ok`, cancelUrl: `${SITE}/non`, expiresAt: new Date(Date.now() + 32 * 60_000), ...more })
  const isPaid = async (id: string) => (await provider.readPayment(id))?.status === 'paid'
  const browser = await chromium.launch(), page = await browser.newPage({ locale: 'fr-FR' })
  /** Une cliente avec une carte de test officielle déjà gardée. */
  const keep = async (card: string) => {
    const customer = await stripe.customers.create({ metadata: { reference: 'essai' } })
    const { id } = await stripe.paymentMethods.attach(card, { customer: customer.id })
    return `${customer.id}/${id}`
  }
  const charge = (methodRef: string, reference = randomUUID()) => provider.chargeInstallment({ ...EUR, reference, methodRef, amountCents: 4967 })

  try {
    // 149 € en une fois : refus, carte expirée, puis réussite, sur la même page
    const once = ask(14900), { providerId, url } = await provider.createPayment(once)
    await check('la même demande rend la même page', async () => (await provider.createPayment(once)).providerId === providerId)
    await page.goto(url)
    await check('la page montre 149,00 €, et aucune autre monnaie', async () => {
      await page.getByText(/149,00\s€/).first().waitFor({ timeout: 30_000 })
      return !/FCFA|CHF|\$/.test(await page.locator('body').innerText())
    })
    for (const [name, card] of [['carte refusée', CARDS.refused], ['carte expirée', CARDS.expired]] as const) {
      await check(`${name} : rien n'est payé, la page reste ouverte`, async () => {
        const frame = await fill(page, card)
        await frame.getByText(name === 'carte refusée' ? /refusée/i : /expir/i).filter({ visible: true }).first().waitFor({ timeout: 30_000 })
        return (await provider.readPayment(providerId))?.status === 'open'
      })
    }
    await check('149 € en une fois : payé, montant et devise justes, carte non gardée', async () => {
      await fill(page, CARDS.ok)
      await page.waitForURL(`${SITE}/**`, { timeout: 45_000 })
      const state = await provider.readPayment(providerId)
      return state?.status === 'paid' && state.amountCents === 14900 && state.currency === 'EUR' && state.reference === once.reference && state.methodRef === null
    })

    await check('490 €, validation de la banque demandée puis donnée', async () => {
      const made = await provider.createPayment(ask(49000))
      await page.goto(made.url)
      await fill(page, CARDS.bank)
      const bank = await frameWith(page, '#test-source-authorize-3ds')
      // La fenêtre de la banque s'affiche avant d'être prête : le premier clic peut se perdre
      await until(async () => {
        if (page.url().startsWith(SITE)) return true
        await bank.locator('#test-source-authorize-3ds').click({ timeout: 1000 }).catch(() => {})
        return false
      })
      await page.waitForURL(`${SITE}/**`, { timeout: 15_000 })
      return isPaid(made.providerId)
    })

    // En trois fois
    let methodRef = ''
    await check('première échéance de 149 € en trois fois : payée, carte gardée', async () => {
      const made = await provider.createPayment(ask(4967, { saveMethod: true }))
      await page.goto(made.url)
      await fill(page, CARDS.ok)
      await page.waitForURL(`${SITE}/**`, { timeout: 45_000 })
      methodRef = (await provider.readPayment(made.providerId))?.methodRef ?? ''
      return methodRef !== ''
    })
    let paid = ''
    await check('échéance suivante : débitée une seule fois, même demandée trois fois', async () => {
      const reference = randomUUID(), first = await charge(methodRef, reference), again = await Promise.all([charge(methodRef, reference), charge(methodRef, reference)])
      paid = first.paymentRef ?? ''
      return first.status === 'paid' && again.every(({ paymentRef }) => paymentRef === paid)
    })
    await check('échéance refusée par la banque', async () => {
      const state = await charge(await keep('pm_card_chargeCustomerFail'))
      return state.status === 'failed' && state.failure === 'DECLINED'
    })
    await check('échéance que la banque veut faire confirmer', async () => {
      const state = await charge(await keep('pm_card_authenticationRequired'))
      return state.status === 'failed' && state.failure === 'AUTHENTICATION'
    })
    await check('changer de carte : la nouvelle est gardée, sans débit', async () => {
      const made = await provider.createCardPage({ ...ask(0), methodRef })
      await page.goto(made.url)
      await fill(page, CARDS.ok)
      await page.waitForURL(`${SITE}/**`, { timeout: 45_000 })
      const state = await provider.readCard(made.providerId)
      return state?.status === 'done' && state.methodRef !== methodRef && state.methodRef?.split('/')[0] === methodRef.split('/')[0]
    })

    // Remboursements
    const refund = (amountCents: number, more = {}) => provider.refund({ key: randomUUID(), paymentRef: paid, amountCents, currency: 'EUR', knownId: null, ...more })
    await check('remboursement partiel, demandé deux fois : fait une fois', async () => {
      const id = randomUUID(), first = await refund(1000, { key: id }), again = await refund(1000, { key: id })
      return first.status === 'succeeded' && first.id === again.id
    })
    await check('remboursement trop grand : refusé', async () => (await refund(4967)).status === 'failed')
    await check('le reste est remboursé', async () => (await refund(3967)).status === 'succeeded')

    // Contestation
    // Une clé de bac à sable sans compte n'a pas le droit de lire une contestation : l'événement signé en montre le contenu
    const { paymentRef } = await charge(await keep('pm_card_createDispute'))
    let dispute: Stripe.Dispute | undefined
    await check('contestation : annoncée, avec son état, son montant et sa date limite', async () => {
      await until(async () => {
        const list = await stripe.events.list({ type: 'charge.dispute.created', limit: 20 })
        dispute = list.data.map(({ data }) => data.object as Stripe.Dispute).find(({ payment_intent }) => payment_intent === paymentRef)
        return Boolean(dispute)
      })
      const state = dispute && disputeOf(dispute)
      return state?.status === 'NEEDS_RESPONSE' && state.amountCents === 4967 && state.dueAt !== null
    })
    const right = dispute && await stripe.disputes.retrieve(dispute.id).then(() => true, () => false)
    if (right) await check('contestation : relue chez Stripe', async () => (await provider.readDispute(dispute!.id))?.paymentRef === paymentRef)
    else console.log('NON VÉRIFIÉ  lecture directe d\'une contestation : la clé n\'a pas le droit « Disputes, lecture »')
    await check('carte oubliée : effacée chez Stripe, et plus aucun débit possible', async () => {
      const card = await keep('pm_card_visa')
      await provider.forgetCard(card)
      return (await charge(card)).status === 'failed'
    })

    // Événements
    let events: string[] = []
    await check('événements : Stripe en donne la liste', async () => {
      events = (await provider.listNotifications(since)).map(({ id }) => id)
      return events.length >= 5
    })
    if (process.argv.includes('--events')) {
      // Ces remboursements ne viennent d'aucune vente du site : reçus, ils attendent un jour avant d'être classés
      await check(`événements : reçus par « stripe listen », signés et traités (${events.length})`, () => until(async () =>
        await usePrisma().providerEvent.count({ where: { id: { in: events } } }) === events.length
        && await usePrisma().providerEvent.count({ where: { id: { in: events }, doneAt: null, subject: right ? undefined : { not: { startsWith: 'dispute:' } }, NOT: { subject: { startsWith: 'refund:' } } } }) === 0, 90))
    }
    else console.log('NON VÉRIFIÉ  réception des événements : relancer avec --events, « pnpm local » et « stripe listen » ouverts')
  }
  finally {
    await browser.close()
  }
  console.log(failures ? `${failures} essai(s) en échec.` : 'Tout est passé.')
  if (failures) process.exitCode = 1
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error && error.constructor === Error ? error.message : 'Échec : Stripe ne répond pas, ou la clé est refusée.')
    process.exitCode = 1
  })
  .finally(closePrisma)
