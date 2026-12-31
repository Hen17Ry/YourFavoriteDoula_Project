import { randomUUID } from 'node:crypto'
import { buildNotification } from '../../server/utils/payments/simulated'
import { createDoneCall, createOpenCohort, createSoloOffer, createUser, db } from '../db/factories'
import { waitMail } from './agenda'
import { age, Client, dropMails, forgetLastTotp, loginDoula, loginMother, raw, totpNow, unknownEmail } from './client'
import { startServer } from './server'
import { expect, test } from './test'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }

const accepted = { terms: 'vente-2', charter: 'charte-1', card: true }
type Person = Awaited<ReturnType<typeof loginDoula>>
async function propose(doula: Person, installments: 1 | 3 = 1, capacity = 12) {
  const email = unknownEmail(), group = await createUser('DOULA')
  const cohort = await createOpenCohort({ doulaId: group.id, capacity }), call = await createDoneCall(doula.user.id, { email })
  expect((await doula.client.send('POST', '/api/doula/sales/send', { callId: call.id, offerId: cohort.offerId, cohortId: cohort.id, installments })).status).toBe(200)
  const { text } = await waitMail(email, mails.sale.PROPOSAL.subject)
  await dropMails(email)
  const { id } = await db.proposal.findFirstOrThrow({ where: { callId: call.id } })
  return { id, email, call, cohort, token: text.match(/proposition#([\w-]{43})/)![1]! }
}
async function start(token: string, client = new Client()) {
  const { data } = await client.send('POST', '/api/sales/start', { token, ...accepted })
  return (data.url as string).split('#')[1]!
}
const act = (id: string, notice = 'now') => new Client().send('POST', '/api/test-payment/act', { id, notice, next: 'ok' })
const findOrder = (proposalId: string) => db.order.findFirstOrThrow({ where: { proposalId }, include: { payments: { orderBy: { installmentNumber: 'asc' } } } })
/** Le worker a traité la notification : la vente est payée, en une fois ou pour la première échéance. */
async function settled(proposalId: string) {
  await expect.poll(async () => (await findOrder(proposalId)).status).toMatch(/PAID$/)
  return findOrder(proposalId)
}

test('payer moins : aucun prix, aucune offre et aucun champ en trop ne passe par la page', async () => {
  const doula = await loginDoula(), { token, id } = await propose(doula), client = new Client()
  for (const extra of [{ priceCents: 1 }, { amountCents: 100 }, { currency: 'XOF' }, { installments: 3 }, { installmentCount: 3 }, { offerId: randomUUID() }, { proposalId: randomUUID() }, { returnUrl: 'https://piege.fr' }]) {
    expect((await client.send('POST', '/api/sales/start', { token, ...accepted, ...extra })).status, JSON.stringify(extra)).toBe(400)
  }
  // Une ancienne version des textes, ou aucune : à relire
  for (const terms of ['', true, null]) expect((await client.send('POST', '/api/sales/start', { token, ...accepted, terms })).status).toBe(400)
  const changed = await client.send('POST', '/api/sales/start', { token, ...accepted, terms: 'vente-0' })
  expect([changed.status, changed.data.data]).toEqual([409, { code: 'terms-changed' }])
  await db.offer.updateMany({ where: { proposals: { some: { id } } }, data: { priceCents: 99900 } })
  const page = await start(token)
  expect((await client.send('POST', '/api/test-payment/open', { id: page })).data).toMatchObject({ amountCents: 14900, currency: 'EUR', status: 'open' })
  // Le faux prestataire ne laisse pas non plus choisir un montant
  expect((await client.send('POST', '/api/test-payment/act', { id: page, notice: 'now', next: 'ok', amountCents: 1 })).status).toBe(400)
  expect((await findOrder(id)).totalCents).toBe(14900)
})

test('payer une fois pour deux : double clic, double retour, double notification', async () => {
  const doula = await loginDoula(), { token, id, email } = await propose(doula)
  const pages = await Promise.all(Array.from({ length: 4 }, () => start(token)))
  expect(new Set(pages).size).toBe(1)
  const results = await Promise.all([act(pages[0]!, 'twice'), act(pages[0]!, 'twice')])
  expect(results.map(({ status }) => status).sort()).toEqual([200, 409])
  await settled(id)
  expect(await db.order.count({ where: { proposalId: id } })).toBe(1)
  expect(await db.enrollment.count({ where: { user: { email } } })).toBe(1)
  expect((await new Client().send('POST', '/api/sales/start', { token, ...accepted })).data.data).toEqual({ code: 'paid' })
  // Le même lien, ouvert par quelqu'un d'autre après l'achat : ni nom, ni adresse, ni accès
  const { status, data } = await new Client().send('POST', '/api/sales/open', { token })
  expect([status, data.state]).toEqual([200, 'paid'])
  expect(JSON.stringify(data)).not.toMatch(new RegExp(`Nina|${email}|visio`))
  await waitMail(email, mails.sale.WELCOME.subject)
  await new Promise(resolve => setTimeout(resolve, 1500))
  expect(await db.saleNotice.count({ where: { kind: 'WELCOME', order: { proposalId: id } } })).toBe(1)
  await dropMails(email)
})

test('voir ou payer les achats d\'une autre', async () => {
  const doula = await loginDoula(), { token, id, email } = await propose(doula, 3)
  await act(await start(token))
  const order = await settled(id), stranger = await loginMother()
  expect((await stranger.client.send('GET', '/api/mother/purchases')).data.purchases).toEqual([])
  for (const query of [`?userId=${order.userId}`, `?id=${order.id}`]) expect(JSON.stringify((await stranger.client.send('GET', `/api/mother/purchases${query}`)).data)).not.toContain(order.id)
  const [theirs, invented] = [await stranger.client.send('POST', '/api/mother/purchases/pay', { paymentId: order.payments[1]!.id }), await stranger.client.send('POST', '/api/mother/purchases/pay', { paymentId: randomUUID() })]
  expect(theirs.status).toBe(404)
  expect(theirs.data).toEqual(invented.data)
  // Ni changer la carte d'une autre
  const [card, none] = [await stranger.client.send('POST', '/api/mother/purchases/card', { orderId: order.id }), await stranger.client.send('POST', '/api/mother/purchases/card', { orderId: randomUUID() })]
  expect([card.status, card.data]).toEqual([404, none.data])
  for (const token of ['a'.repeat(43), 'b'.repeat(43)]) expect((await new Client().send('POST', '/api/sales/open', { token })).status).toBe(410)
  for (const token of ['', id, `${'a'.repeat(43)}'`, 12]) expect((await new Client().send('POST', '/api/sales/open', { token })).status).toBe(400)
  await dropMails(email)
})

test('notification fausse, ancienne, modifiée ou rejouée : rien ne change', async () => {
  const doula = await loginDoula(), { token, id, email } = await propose(doula), page = await start(token)
  const send = (body: string, signature?: string, headers: Record<string, string> = {}) => raw('/api/payments/notification', { method: 'POST', body, headers: { 'content-type': 'application/json', ...(signature ? { 'payment-signature': signature } : {}), ...headers } })
  const secret = process.env.AUTH_KEY!
  const good = buildNotification(secret, `payment:${page}`), old = buildNotification(secret, `payment:${page}`, 'evt_vieux', new Date(Date.now() - 6 * 60_000))
  expect((await send(good.body)).status).toBe(400)
  expect((await send(good.body, `t=${Date.now()},v1=${'0'.repeat(64)}`)).status).toBe(400)
  expect((await send(good.body.replace('payment.updated', 'payment.paid'), good.signature)).status).toBe(400)
  expect((await send(old.body, old.signature)).status).toBe(400)
  // Bien signée, mais rien n'est payé : le serveur relit l'état chez le prestataire
  expect((await send(good.body, good.signature)).status).toBe(200)
  expect((await findOrder(id)).status).toBe('PENDING')
  // Le worker l'a traitée : la même, renvoyée après le paiement, ne compte plus
  await expect.poll(() => db.providerEvent.count({ where: { subject: `payment:${page}`, doneAt: { not: null } } })).toBe(1)
  await act(page, 'lost')
  expect((await send(good.body, good.signature)).status, 'déjà utilisée').toBe(200)
  expect((await findOrder(id)).status).toBe('PENDING')
  const next = buildNotification(secret, `payment:${page}`)
  expect((await send(next.body, next.signature)).status).toBe(200)
  await expect.poll(async () => (await findOrder(id)).status).toBe('PAID')
  // L'exception d'origine ne vaut que pour cette route
  for (const path of ['/api/sales/start', '/api/test-payment/act', '/api/doula/sales/send']) expect((await raw(path, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status, path).toBe(403)
  await dropMails(email)
})

test('compte de doula volé : ni prix, ni remboursement, ni inconnue, ni attribution', async () => {
  const [a, b] = [await loginDoula(), await loginDoula()], solo = await createSoloOffer()
  const { id, email, call, cohort } = await propose(b), theirs = await createDoneCall(b.user.id), mine = await createDoneCall(a.user.id)
  const send = (body: object) => a.client.send('POST', '/api/doula/sales/send', body)
  const choice = { offerId: cohort.offerId, cohortId: cohort.id, installments: 1 }
  // L'appel de la doula B répond comme un appel inventé
  const [other, invented] = [await send({ callId: theirs.id, ...choice }), await send({ callId: randomUUID(), ...choice })]
  expect([other.status, other.data]).toEqual([404, invented.data])
  for (const extra of [{ priceCents: 1 }, { email: 'piege@example.com' }, { doulaId: b.user.id }, { returnUrl: 'https://piege.fr' }]) expect((await send({ callId: mine.id, ...choice, ...extra })).status, JSON.stringify(extra)).toBe(400)
  // Installation pas finie : elle ne reçoit pas, et ne peut pas non plus suivre une mère seule
  const setReady = (readyAt: Date | null) => db.doulaCalendar.update({ where: { doulaId: a.user.id }, data: { readyAt } })
  await setReady(null)
  expect((await send({ callId: mine.id, offerId: solo.id, cohortId: null, installments: 1 })).data.data).toEqual({ code: 'doula' })
  await setReady(new Date())
  for (const [path, body] of [
    ['sales/refund', { id, amountCents: 1, expected: 1, reason: 'OTHER', code: '123456' }], ['sales/cancel', { id }], ['sales/resend', { id }], ['sales/resolve', { id }], ['sales/export', { from: '2026-01-01', to: '2026-12-31' }],
    ['clients/reassign', { id: randomUUID(), doulaId: a.user.id }], ['settings/retention', { on: false }],
  ] as const) for (const { client } of [a, b, await loginMother()]) expect((await client.send('POST', `/api/admin/${path}`, body)).status, path).toBe(403)
  for (const path of ['/api/admin/sales', `/api/admin/sales/detail?id=${id}`]) expect((await b.client.send('GET', path)).status).toBe(403)
  // Ce qu'elle voit de sa propre vente : un état, rien d'autre
  const { data } = await b.client.send('GET', '/api/doula/calls')
  expect((data.proposals as Record<string, string>)[call.id]).toBe('sent')
  const options = JSON.stringify((await a.client.send('GET', '/api/doula/sales/options')).data)
  expect(options).toContain(cohort.id)
  expect(options).not.toMatch(/visio|meetingUrl|Groupe du test|email/)
  await dropMails(email)
})

test('administrateur : vérification récente, nouveau code, jamais plus que le montant, relevé sans nom', async () => {
  const doula = await loginDoula(), admin = await loginDoula('ADMIN'), { token, id, email } = await propose(doula)
  await act(await start(token))
  const order = await settled(id)
  const refund = async (body: object, code?: string) => {
    if (!code) await forgetLastTotp(admin.user.id)
    return admin.client.send('POST', '/api/admin/sales/refund', { id: order.id, amountCents: 5000, expected: 14900, reason: 'REQUESTED', code: code ?? totpNow(admin.secret), ...body })
  }
  expect((await refund({}, admin.activationCode)).data.data).toEqual({ code: 'wrong' })
  expect((await refund({ amountCents: 14901 })).data.data).toEqual({ code: 'too-high' })
  for (const body of [{ amountCents: -1 }, { amountCents: 0 }, { amountCents: 1.5 }, { reason: 'elle est malade' }, { note: 'santé' }]) expect((await refund(body)).status, JSON.stringify(body)).toBe(400)
  expect((await refund({ id: randomUUID() })).status).toBe(404)
  expect((await refund({})).status).toBe(200)
  // Le même clic une seconde fois : le montant restant a changé
  expect((await refund({})).data.data).toEqual({ code: 'changed' })
  expect((await refund({ amountCents: 9900, expected: 9900 })).data).toEqual({ ok: true, isFull: true })
  // L'accès se ferme quand le prestataire a confirmé
  await expect.poll(async () => (await db.enrollment.findFirstOrThrow({ where: { orderId: order.id } })).status).toBe('ENDED')

  const today = new Date().toISOString().slice(0, 10)
  const csv = await admin.client.send('POST', '/api/admin/sales/export', { from: today, to: today })
  expect(csv.headers.get('content-type')).toContain('text/csv')
  expect(String(csv.data)).toContain('"149,00"')
  expect(String(csv.data)).not.toMatch(new RegExp(`Nina|${email}`))
  for (const range of [{ from: '2020-01-01', to: '2026-12-31' }, { from: today, to: '2020-01-01' }, { from: 'hier', to: today }]) expect((await admin.client.send('POST', '/api/admin/sales/export', range)).status).toBe(400)
  expect(JSON.stringify((await admin.client.send('GET', `/api/admin/sales/detail?id=${id}`)).data)).not.toContain(email)

  await age(admin.client.session!)
  for (const [path, body] of [['refund', { id: order.id, amountCents: 1, expected: 1, reason: 'OTHER', code: '123456' }], ['cancel', { id }], ['resend', { id }], ['resolve', { id }], ['export', { from: today, to: today }]] as const) {
    expect((await admin.client.send('POST', `/api/admin/sales/${path}`, body)).data.data, path).toEqual({ code: 'recent-login' })
  }
  expect((await admin.client.send('POST', '/api/admin/settings/retention', { on: true, calls: 0 })).data.data).toEqual({ code: 'recent-login' })
  await dropMails(email)
})

test('sur un vrai site, le paiement simulé ne démarre pas, et ses pages n\'existent pas', async () => {
  await expect(startServer(3131, { APP_URL: 'https://exemple.fr', PAYMENT_PROVIDER: 'simulated' })).rejects.toThrow('PAYMENT_PROVIDER')
  // Une vraie clé, sans le réglage « paiements réels » : rien ne démarre, et la clé n'est pas répétée
  const live = ['sk', 'live', 'fausse000000'].join('_')
  await expect(startServer(3133, { STRIPE_SECRET_KEY: live })).rejects.toThrow(/REAL_PAYMENTS/)
  await expect(startServer(3133, { STRIPE_SECRET_KEY: live })).rejects.not.toThrow(/fausse/)
  const server = await startServer(3132, { APP_URL: 'https://exemple.fr' })
  try {
    for (const page of ['/paiement-test', '/Paiement-Test/']) expect((await fetch(server.url + page, { headers: { accept: 'text/html' } })).status, page).toBe(404)
    const post = (path: string, body: object) => fetch(`${server.url}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'origin': 'https://exemple.fr' }, body: JSON.stringify(body) })
    const id = `test_page_${'a'.repeat(43)}`
    expect((await post('/api/test-payment/open', { id })).status).toBe(404)
    expect((await post('/api/test-payment/act', { id, notice: 'now', next: 'ok' })).status).toBe(404)
    const { body, signature } = buildNotification(process.env.AUTH_KEY!, `payment:${id}`)
    expect((await fetch(`${server.url}/api/payments/notification`, { method: 'POST', headers: { 'content-type': 'application/json', 'payment-signature': signature }, body })).status).toBe(404)
  }
  finally {
    server.stop()
  }
})
