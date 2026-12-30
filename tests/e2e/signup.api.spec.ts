import { expect, test } from '@playwright/test'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { hitLimit, LIMITS } from '../../server/utils/rate-limit'
import { createPlan, createUser, createVisit, db, redis } from '../db/factories'
import { Client, dropMails, loginDoula, loginMother, readMail, unknownEmail } from './client'

const body = (email: string, more = {}) => ({ firstName: 'Nina', email, timezone: 'Europe/Paris', terms: true, website: '', ...more })
const ask = (client: Client, email: string, more = {}) => client.send('POST', '/api/auth/signup', body(email, more))
const { fresh, known } = mails.signup

test('adresse neuve ou connue : même réponse, même cookie, et seul l\'e-mail le dit', async () => {
  const { email } = await createUser(), stranger = unknownEmail(), answers = []
  for (const address of [email, stranger]) {
    const client = new Client(), start = await ask(client, address)
    const headers = Object.fromEntries([...start.headers].filter(([name]) => !['date', 'set-cookie'].includes(name)))
    const cookie = start.headers.getSetCookie().map(value => value.replace(/=[\w-]{43}/, '=…').replace(/Expires=[^;]+/i, ''))
    const wrong = await client.code('000000')
    answers.push({ status: start.status, body: start.data, headers, cookie, code: wrong.status, reason: wrong.data.data })
  }
  expect(answers[0]).toEqual(answers[1])
  expect(answers[0]).toMatchObject({ status: 200, body: { ok: true } })
  const toKnown = await readMail(email, 60, known.subject), toNew = await readMail(stranger, 60, fresh.subject)
  expect(toKnown!.text).toContain('Vous avez déjà un compte')
  // Le prénom écrit par un inconnu n'arrive jamais chez quelqu'un qui a un compte
  expect(toKnown!.text).not.toContain('Nina')
  expect(toNew!.text).toContain('Nina')
  // Rien n'existe avant la confirmation
  expect(await db.user.count({ where: { email: stranger } })).toBe(0)
})

test('durées comparables : l\'heure de la réponse ne dit rien', async () => {
  const times: Record<'known' | 'new', number[]> = { known: [], new: [] }
  for (let i = 0; i < 24; i++) {
    const kind = i % 2 ? 'known' as const : 'new' as const, email = kind === 'known' ? (await createUser()).email : unknownEmail()
    const client = new Client(), from = performance.now()
    expect((await ask(client, email)).status).toBe(200)
    times[kind].push(performance.now() - from)
    await dropMails(email)
  }
  const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!
  expect(Math.abs(middle(times.known) - middle(times.new))).toBeLessThan(40)
})

test('le code ouvre l\'espace gratuit, et rien de payant', async () => {
  const email = unknownEmail(), client = new Client()
  await ask(client, email)
  const { code } = (await readMail(email, 60, fresh.subject))!
  expect((await client.code(code)).data).toEqual({ next: '/espace' })
  expect(await db.user.findUniqueOrThrow({ where: { email } })).toMatchObject({ role: 'MOTHER', staffStatus: null, firstName: 'Nina' })
  expect((await client.send('GET', '/api/mother/overview')).data).toMatchObject({ situation: { state: 'free' }, current: null })
  for (const path of ['/api/doula/overview', '/api/admin/overview', '/api/program/nourrir-bebe']) expect((await client.send('GET', path)).status, path).toBeGreaterThanOrEqual(403)
  // Le même code une seconde fois, ailleurs : plus rien
  expect((await new Client().code(code)).status).toBe(401)
})

test('ni rôle, ni accord oublié, ni champ en trop', async () => {
  const client = new Client(), email = unknownEmail()
  for (const more of [{ role: 'ADMIN' }, { role: 'DOULA' }, { staffStatus: 'ACTIVE' }, { terms: false }, { terms: undefined }, { firstName: '' }, { firstName: 'voir https://autre.example' }, { timezone: 'Nulle/Part' }, { email: 'non' }]) {
    expect((await ask(client, email, more)).status, JSON.stringify(more)).toBe(400)
  }
  // Le leurre répond comme les autres, sans rien envoyer
  expect((await ask(client, email, { website: 'x' })).data).toEqual({ ok: true })
  expect(await readMail(email, 15, fresh.subject)).toBeNull()
})

test('une doula ou un administrateur qui passe par là garde sa double authentification', async () => {
  const { user } = await loginDoula('ADMIN'), client = new Client()
  await redis.del(...await redis.keys('login:pace:*'), 'aucune')
  await ask(client, user.email)
  const { code } = (await readMail(user.email, 60, known.subject))!
  expect((await client.code(code)).data).toEqual({ next: '/connexion/verification' })
  expect((await client.send('GET', '/api/admin/overview')).status).toBe(401)
})

test('limite par adresse IP, sans gêner une autre', async () => {
  const client = new Client(), statuses = []
  for (let i = 0; i <= LIMITS.signupByIp.free; i++) statuses.push((await ask(client, unknownEmail())).status)
  expect(statuses).toEqual([...Array.from({ length: LIMITS.signupByIp.free }, () => 200), 429])
  expect((await ask(new Client(), unknownEmail())).status).toBe(200)
})

test('lecture du carnet : au-delà de la limite, chaque route refuse, et seulement pour ce compte', async () => {
  const her = await loginMother(), other = await loginMother(), plan = await createPlan(her.user.id), visit = await createVisit(her.user.id)
  const paths = ['/api/mother/notebook', '/api/mother/notebook/plan?type=BIRTH', `/api/mother/notebook/sheet?id=${plan.id}`, '/api/mother/notebook/visits', `/api/mother/notebook/visits/detail?id=${visit.id}`]
  await db.consent.create({ data: { userId: her.user.id, type: 'NOTEBOOK', textVersion: 'test', grantedAt: new Date() } })
  for (const path of paths) expect((await her.client.send('GET', path)).status, path).toBe(200)
  // Les cinq lectures ci-dessus comptent : il en reste autant de moins
  for (let i = paths.length; i < LIMITS.notebookReadsByUser.free; i++) expect(await hitLimit(redis, 'notebookReadsByUser', her.user.id)).toBe(0)
  for (const path of paths) {
    const refused = await her.client.send('GET', path)
    expect(refused.status, path).toBe(429)
    expect(Number(refused.headers.get('retry-after')), path).toBeGreaterThan(30)
  }
  expect((await other.client.send('GET', paths[0]!)).status).toBe(200)
})
