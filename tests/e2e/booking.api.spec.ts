import { randomUUID } from 'node:crypto'
import { MAX_NEW_CALLS, MAX_REMINDED } from '../../server/utils/calls'
import { db } from '../db/factories'
import { BASE, Client, dropMails, loginDoula, loginMother, newIp, raw, unknownEmail } from './client'
import { countMails, test, waitMail } from './agenda'
import { startServer } from './server'
import { expect } from './test'

let doulaId = ''
test.beforeEach(({ doula }) => {
  doulaId = doula.id
})
const body = (startsAt: string, data: object = {}) => ({ startsAt, doulaId, firstName: 'Nina', email: unknownEmail(), phone: null, timezone: 'America/Toronto', website: '', ...data })
const book = (data: object, client = new Client()) => client.send('POST', '/api/calls/book', data)
const HOUR = 3_600_000

test('l\'API publique ne donne que des heures libres, et la même réponse à tout le monde', async ({ doula }) => {
  const email = unknownEmail()
  const [first, second, third] = await doula.slots()
  const fresh = await book(body(first!, { email }))
  expect(fresh.status).toBe(200)
  const again = await book(body(second!, { email }))
  const trapped = await book(body(third!, { website: 'https://robot.example' }))
  for (const { status, data } of [fresh, again, trapped]) {
    expect(status).toBe(200)
    expect(data).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/) })
  }
  const slots = await new Client().send('GET', '/api/calls/slots')
  // Rien d'autre que l'heure et le prénom : ni e-mail, ni lien visio, ni nombre d'appels
  expect(Object.keys(slots.data)).toEqual(['doulas', 'slots'])
  expect(slots.data.doulas).toEqual([{ id: doula.id, firstName: 'Test' }])
  const free = slots.data.slots as { at: string, doulas: number[] }[]
  for (const slot of free) expect(slot).toEqual({ at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/), doulas: [0] })
  const times = free.map(({ at }) => at)
  // L'heure « réservée » par une adresse déjà connue disparaît comme les autres ; celle du robot reste
  expect(times).not.toContain(first)
  expect(times).not.toContain(second)
  expect(times).toContain(third)
  expect(slots.headers.get('cache-control') ?? '').not.toMatch(/public|max-age=[1-9]/)
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(1)
  // L'e-mail, lui, renvoie vers l'appel existant
  await expect.poll(() => countMails(email), { timeout: 15_000 }).toBe(2)
  for (const to of [email, doula.email]) await dropMails(to)
})

test('la durée de la réponse ne dit pas si l\'adresse a déjà un appel', async ({ doula }) => {
  const slots = await doula.slots(), email = unknownEmail(), times = []
  for (const [i, slot] of slots.slice(0, 6).entries()) {
    const start = performance.now()
    expect((await book(body(slot, i % 2 ? { email } : i ? {} : { email }))).status).toBe(200)
    times.push(performance.now() - start)
  }
  // Un palier entier, pour une adresse connue comme pour une neuve. Sans lui : 40 à 50 ms
  for (const time of times) expect(time).toBeGreaterThanOrEqual(299)
  for (const to of [email, doula.email]) await dropMails(to)
})

test('heure modifiée dans la requête, champs en trop ou faux : refusés', async ({ doula }) => {
  const [slot] = await doula.slots()
  const time = Date.parse(slot!)
  const at = (ms: number) => new Date(ms).toISOString()
  for (const [name, startsAt] of [['décalée', at(time + 60_000)], ['passée', at(Date.now() - 24 * HOUR)], ['trop proche', at(time - 24 * HOUR)], ['trop loin', at(time + 40 * 24 * HOUR)], ['hors horaires', at(time + 12 * HOUR)]] as const) {
    const { status, data } = await book(body(startsAt))
    expect([status, data.data?.code], name).toEqual([409, 'taken'])
  }
  for (const wrong of [
    { startsAt: 'demain' }, { startsAt: `${slot!.slice(0, 19)}+02:00` }, { firstName: '<img src=x>' }, { firstName: 'www.piege.fr' }, { email: 'nina' }, { email: 'a@example.com\nBcc: b@example.com' },
    { phone: 'appelle-moi' }, { timezone: 'Mars/Olympus' }, { doulaId: 'awa' }, { doulaId: undefined }, { role: 'ADMIN' }, { userId: randomUUID() }, { status: 'COMPLETED' }, { website: undefined }, { message: 'Je suis enceinte' },
  ]) expect((await book({ ...body(slot!), ...wrong })).status, JSON.stringify(wrong)).toBe(400)
  // Une doula inventée répond comme une heure prise. Une autre doula est libre : elle est proposée, jamais imposée
  expect((await book(body(slot!, { doulaId: randomUUID() }))).data.data).toEqual({ code: 'other', doula: { id: doula.id, firstName: 'Test' } })
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
})

test('deux personnes, le même créneau, en même temps : une seule réussit', async ({ doula }) => {
  const [slot] = await doula.slots()
  const results = await Promise.all(Array.from({ length: 5 }, () => book(body(slot!))))
  expect(results.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409, 409])
  await waitMail(doula.email, 'Nouvel appel')
  await dropMails(doula.email)
})

test('robot qui insiste : limite par adresse IP, par e-mail, puis plafond du jour et avis à la doula', async ({ doula }) => {
  const slots = await doula.slots()
  const robot = new Client()
  const statuses = []
  for (let i = 0; i < 12; i++) statuses.push((await book(body(at(slots[0]!, i)), robot)).status)
  expect(statuses.slice(0, 10)).not.toContain(429)
  expect(statuses.slice(-1)).toEqual([429])

  const email = unknownEmail(), home = new Client()
  const byEmail = []
  for (let i = 0; i < 8; i++) byEmail.push((await book(body(at(slots[0]!, i), { email }), home)).status)
  expect(byEmail.at(-1)).toBe(429)

  // Une adresse IP et un e-mail neufs à chaque fois
  let accepted = 0
  for (const slot of slots.slice(0, MAX_NEW_CALLS + 4)) accepted += (await book(body(slot))).status === 200 ? 1 : 0
  expect(accepted).toBe(MAX_NEW_CALLS)
  expect((await new Client().send('GET', '/api/calls/slots')).data.slots).toEqual([])
  // L'avis dit quoi faire, avec le nombre exact
  const { text } = await waitMail(doula.email, 'Beaucoup de réservations')
  expect(text).toContain(`${MAX_NEW_CALLS} réservations`)
  expect(text).toContain('Annuler cet appel')
  await dropMails(doula.email)
})

test('une même personne ne reçoit pas des dizaines d\'e-mails, même de plusieurs adresses IP', async ({ doula }) => {
  const slots = await doula.slots(), email = unknownEmail(), statuses = []
  for (const slot of slots.slice(0, 11)) statuses.push((await book(body(slot, { email }))).status)
  // Personne ne peut s'en servir pour empêcher quelqu'un de réserver, ni pour savoir qu'elle a un appel
  expect(statuses).toEqual(Array(11).fill(200))
  await expect.poll(() => countMails(email), { timeout: 20_000 }).toBe(1 + MAX_REMINDED)
  const { id } = await db.discoveryCall.findFirstOrThrow({ where: { email } })
  expect(await db.callNotice.count({ where: { callId: id, kind: 'EXISTING' } })).toBe(MAX_REMINDED)
  for (const to of [email, doula.email]) await dropMails(to)
})

test('une seule adresse IP ne remplit pas la journée d\'une doula, et ne bloque pas l\'adresse d\'une autre', async ({ doula }) => {
  const slots = await doula.slots(), robot = new Client()
  const statuses = []
  for (const slot of slots.slice(0, 7)) statuses.push((await book(body(slot), robot)).status)
  expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429])
  expect((await new Client().send('GET', '/api/calls/slots')).data.slots).not.toEqual([])

  // Six essais avec l'e-mail d'une inconnue : elle réserve quand même, depuis chez elle
  const email = unknownEmail(), other = new Client()
  for (let i = 0; i < 8; i++) await book(body(at(slots[0]!, i), { email }), other)
  expect((await book(body(at(slots[0]!, 9), { email }), other)).status).toBe(429)
  expect((await book(body(slots[8]!, { email }))).status).toBe(200)

  // Un créneau déjà pris n'use pas les cinq réservations du jour
  const unlucky = new Client()
  for (let i = 0; i < 6; i++) expect((await book(body(slots[0]!), unlucky)).status).toBe(409)
  expect((await book(body(slots[9]!), unlucky)).status).toBe(200)
})
const at = (slot: string, minutes: number) => new Date(Date.parse(slot) + (minutes + 1) * 60_000).toISOString()

test('lien personnel : celui d\'une autre, inconnu, réutilisé, ou après l\'appel', async ({ doula }) => {
  const [first, second, third] = await doula.slots()
  const [mine, hers] = [unknownEmail(), unknownEmail()]
  await book(body(first!, { email: mine }))
  await book(body(second!, { email: hers }))
  const [{ token }, other] = [await waitMail(mine, 'Votre appel'), await waitMail(hers, 'Votre appel')]
  const client = new Client()
  const open = (value: unknown) => client.send('POST', '/api/calls/open', { token: value })

  const opened = await open(token)
  expect(opened.data).toMatchObject({ startsAt: first, cancelled: false, canChange: true })
  expect(JSON.stringify(opened.data)).not.toMatch(/Nina|example\.com/)
  expect(Object.keys(opened.data).sort()).toEqual(['canChange', 'cancelled', 'channel', 'doula', 'endsAt', 'move', 'startsAt', 'timezone'])
  expect((await open('a'.repeat(43))).status).toBe(410)
  for (const wrong of ['', 'abc', null, { $ne: '' }]) expect((await open(wrong)).status).toBe(400)
  // Un jeton dans l'adresse ne sert à rien
  expect((await client.send('GET', `/api/calls/open?token=${token}`)).status).toBeGreaterThanOrEqual(401)

  expect((await client.send('POST', '/api/calls/move', { token, doulaId, startsAt: second })).data.data?.code).toBe('taken')
  expect((await client.send('POST', '/api/calls/move', { token, doulaId, startsAt: third })).status).toBe(200)
  // Son jeton ne touche que son appel
  expect((await client.send('POST', '/api/calls/cancel', { token })).status).toBe(200)
  expect((await client.send('POST', '/api/calls/cancel', { token })).status).toBe(409)
  expect((await client.send('POST', '/api/calls/move', { token, doulaId, startsAt: first })).status).toBe(409)
  expect((await open(token)).data).toMatchObject({ cancelled: true, canChange: false, move: { slots: [] } })
  expect((await db.discoveryCall.findFirstOrThrow({ where: { email: hers } })).status).toBe('BOOKED')

  await db.discoveryCall.updateMany({ where: { email: hers }, data: { startsAt: new Date(Date.now() - HOUR), endsAt: new Date(Date.now() - HOUR / 2) } })
  for (const path of ['open', 'cancel']) expect((await client.send('POST', `/api/calls/${path}`, { token: other.token })).status).toBe(410)
  for (const to of [mine, hers, doula.email]) await dropMails(to)
})

test('espace de la doula : fermé aux mères, et aux autres doulas', async ({ doula }) => {
  const [slot] = await doula.slots()
  const email = unknownEmail()
  await book(body(slot!, { email }))
  const { id } = await db.discoveryCall.findFirstOrThrow({ where: { email } })
  const { client: mother } = await loginMother()
  const { client: other } = await loginDoula()
  for (const path of ['/api/doula/calls', '/api/doula/calendar', '/api/doula/overview']) {
    expect((await new Client().send('GET', path)).status, path).toBe(401)
    expect((await mother.send('GET', path)).status, path).toBe(403)
    expect(JSON.stringify((await other.send('GET', path)).data), path).not.toContain(email)
  }
  expect((await mother.send('POST', '/api/doula/calls/cancel', { id, note: '' })).status).toBe(403)
  expect((await other.send('POST', '/api/doula/calls/cancel', { id, note: '' })).status).toBe(404)
  expect((await other.send('POST', '/api/doula/calls/mark', { id, status: 'COMPLETED' })).status).toBe(404)
  const exception = await db.availabilityException.create({ data: { doulaId: doula.id, kind: 'BLOCKED', firstDay: new Date('2030-01-01'), lastDay: new Date('2030-01-01') } })
  expect((await other.send('POST', '/api/doula/calendar/exceptions/remove', { id: exception.id })).status).toBe(404)
  for (const settings of [{ meetingUrl: 'http://visio.example.com' }, { meetingUrl: 'javascript:alert(1)' }, { maxPerDay: 0 }, { openDays: 5000 }, { doulaId: doula.id }]) {
    expect((await other.send('PUT', '/api/doula/calendar/settings', { meetingUrl: null, minNoticeHours: 24, openDays: 30, breakMinutes: 10, maxPerDay: 4, ...settings })).status, JSON.stringify(settings)).toBe(400)
  }
  expect((await db.discoveryCall.findUniqueOrThrow({ where: { id } })).status).toBe('BOOKED')
  for (const to of [email, doula.email]) await dropMails(to)
})

test('journaux : ni prénom, ni e-mail, ni numéro, ni jeton', async ({ doula }) => {
  const server = await startServer(3112)
  try {
    const [slot, next] = await doula.slots()
    const email = unknownEmail()
    const client = new Client(server.url, newIp())
    await client.send('POST', '/api/calls/book', body(slot!, { email, firstName: 'Philomène', phone: '+33612345678' }))
    const { token } = await waitMail(email, 'Votre appel')
    await client.send('POST', '/api/calls/open', { token })
    await client.send('POST', '/api/calls/move', { token, doulaId, startsAt: next })
    await client.send('POST', '/api/calls/cancel', { token })
    await client.send('POST', '/api/calls/book', { email, token })
    await raw(`/mon-appel/${token}`, { base: server.url, ip: '127.0.0.1' })
    await expect.poll(() => server.output()).toContain('call_cancelled')
    const output = server.output()
    expect(output).toContain('call_booked')
    for (const secret of [email, 'Philomène', '612345678', token]) expect(output).not.toContain(secret)
    for (const to of [email, doula.email]) await dropMails(to)
  }
  finally {
    server.stop()
  }
})

test('origine étrangère refusée sur chaque route publique d\'appel', async () => {
  for (const path of ['book', 'open', 'move', 'cancel']) expect((await new Client(BASE).send('POST', `/api/calls/${path}`, {}, { origin: 'https://piege.example' })).status, path).toBe(403)
})
