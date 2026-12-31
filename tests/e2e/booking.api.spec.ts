import { randomUUID } from 'node:crypto'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { MAX_NEW_CALLS } from '../../server/utils/calls'
import { keyedHash } from '../../server/utils/crypto'
import { listHolds, MAX_HOLDS } from '../../server/utils/holds'
import { createUser, db, redis } from '../db/factories'
import { BASE, Client, dropMails, forgetLastTotp, forgetPace, loginDoula, loginMother, newIp, raw, readMail, totpNow, unknownEmail } from './client'
import { askCall, bookCall, countMails, test, waitMail } from './agenda'
import { startServer } from './server'
import { expect } from './test'

let doulaId = ''
test.beforeEach(({ doula }) => {
  doulaId = doula.id
})
const ask = (startsAt: string, data: object = {}, client = new Client()) => askCall(client, startsAt, doulaId, data)
const HOUR = 3_600_000
const free = async () => ((await new Client().send('GET', '/api/calls/slots')).data.slots as { at: string, doulas: number[] }[])
const times = async () => (await free()).map(({ at }) => at)
const drop = (...list: string[]) => Promise.all(list.map(dropMails))
/** Rend l'heure tout de suite, au lieu d'attendre quinze minutes. */
const forgetHolds = async (email: string) => {
  const mark = keyedHash('email', email)
  for (const hold of (await listHolds(redis, new Date())).filter(hold => hold.email === mark)) await redis.zrem('call-holds', JSON.stringify(hold))
}

test('avant la confirmation, l\'appel n\'existe pas ; après, l\'appel et le compte existent', async ({ doula }) => {
  const email = unknownEmail(), client = new Client()
  const [slot] = await doula.slots()
  const { status, data } = await ask(slot!, { email }, client)
  expect([status, Object.keys(data).sort(), data.status]).toEqual([200, ['status', 'until'], 'held'])
  expect(Date.parse(data.until as string) - Date.now()).toBeGreaterThan(14.5 * 60_000)
  // L'heure n'est plus proposée, et rien ne parle d'elle : ni compte, ni appel, ni message en attente
  expect(await times()).not.toContain(slot)
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
  expect(await db.user.count({ where: { email } })).toBe(0)
  expect(await countMails(doula.email)).toBe(0)
  expect(JSON.stringify(await redis.zrange('call-holds', 0, -1))).not.toMatch(new RegExp(`Nina|${email}`))

  const mail = (await readMail(email, 60, mails.booking.subject))!
  expect(mail.text).toContain(mails.booking.text)
  // Un code faux ne réserve rien
  expect((await client.code('000000' === mail.code ? '111111' : '000000')).status).toBe(401)
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
  expect((await client.code(mail.code)).data).toEqual({ next: '/espace/rendez-vous/appel?etat=nouveau' })
  const user = await db.user.findUniqueOrThrow({ where: { email } })
  expect(user).toMatchObject({ role: 'MOTHER', firstName: 'Nina', termsVersion: expect.stringMatching(/^charte-/) })
  expect(await db.discoveryCall.findFirstOrThrow({ where: { doulaId: doula.id } })).toMatchObject({ userId: user.id, email, status: 'BOOKED', startsAt: new Date(slot!) })
  await waitMail(doula.email, 'Nouvel appel')
  await waitMail(email, 'Votre appel')
  // Le même code ne sert pas deux fois
  expect((await client.code(mail.code)).status).toBe(401)
  await drop(email, doula.email)
})

test('la même réponse, que l\'adresse ait déjà un compte, un appel, un poste dans l\'équipe, ou rien', async ({ doula }) => {
  const slots = await doula.slots()
  const known = await createUser('MOTHER'), staff = await createUser('ADMIN'), off = await createUser('DOULA')
  await db.user.update({ where: { id: off.id }, data: { staffStatus: 'DISABLED' } })
  const booked = await bookCall(slots[0]!, doula.id)
  const answers = []
  for (const [i, email] of [unknownEmail(), known.email, booked.email, staff.email, off.email].entries()) {
    const start = performance.now()
    const { status, data, headers } = await ask(slots[i + 1]!, { email })
    const time = performance.now() - start
    answers.push({ status, keys: Object.keys(data).sort(), state: data.status, cookies: headers.getSetCookie().map(cookie => cookie.replace(/=[^;]*/, '')) })
    // Toujours un palier entier : la durée ne dit rien non plus
    expect(time, email).toBeGreaterThanOrEqual(299)
    expect(await times(), 'l\'heure disparaît dans tous les cas').not.toContain(slots[i + 1])
  }
  for (const answer of answers) expect(answer).toEqual(answers[0])

  // Seul l'e-mail dit la vérité, à elle seule
  expect((await readMail(known.email, 60, mails.booking.subject))!.text).toContain(mails.booking.textKnown)
  expect((await readMail(staff.email, 60, mails.signup.known.subject))!.text).not.toContain(mails.booking.text)
  expect(await countMails(off.email)).toBe(0)
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(1)
  await drop(booked.email, known.email, staff.email, doula.email)
})

test('une adresse qui a déjà un appel : confirmer n\'en crée pas un second, et rend l\'heure', async ({ doula }) => {
  const [first, second] = await doula.slots()
  const { email } = await bookCall(first!, doula.id)
  const again = new Client()
  await ask(second!, { email }, again)
  const mail = (await readMail(email, 60, mails.booking.subject))!
  expect((await again.link(mail.token)).data).toEqual({ next: '/espace/rendez-vous/appel?etat=prevu' })
  expect(await db.discoveryCall.count({ where: { email } })).toBe(1)
  expect(await times()).toContain(second)
  // Une fois connectée, elle le sait, et rien n'est gardé
  expect((await again.send('POST', '/api/calls/book', { startsAt: second, doulaId, phone: null, timezone: 'Europe/Paris' })).data.data?.code).toBe('already')
  await drop(email, doula.email)
})

test('demande faite par quelqu\'un d\'autre : ouvrir le lien ne réserve rien, la mère relit et décide', async ({ doula }) => {
  const [slot, next] = await doula.slots()
  const victim = await createUser('MOTHER'), attacker = new Client(), hers = new Client()
  // Un e-mail de connexion ordinaire, puis la même demande changée en réservation avec le numéro d'un inconnu
  await attacker.start(victim.email)
  const mail = (await readMail(victim.email))!
  expect((await ask(slot!, { email: victim.email, phone: '+33612345678' }, attacker)).data.status).toBe('held')
  await expect.poll(async () => JSON.stringify(await redis.hgetall(`login:request:${(await redis.zrange(`login:active:${keyedHash('email', victim.email)}`, 0, 0))[0]}`))).toContain(slot!)
  expect((await hers.link(mail.token)).data).toEqual({ next: '/espace/rendez-vous/appel' })
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
  const { waiting } = (await hers.send('GET', '/api/mother/call')).data as { waiting: { hold: string } }
  expect(waiting).toMatchObject({ startsAt: slot, phone: '+33612345678', doula: 'Test' })
  // Le numéro d'une autre demande, ou un autre compte : rien
  const { client: other } = await loginMother()
  expect((await other.send('POST', '/api/mother/call/confirm', { hold: waiting.hold, accept: true })).data.data?.code).toBe('expired')
  expect((await hers.send('POST', '/api/mother/call/confirm', { hold: randomUUID(), accept: true })).data.data?.code).toBe('expired')
  // Elle refuse : l'heure est rendue, et la demande n'existe plus
  expect((await hers.send('POST', '/api/mother/call/confirm', { hold: waiting.hold, accept: false })).data).toEqual({ state: null })
  expect(await times()).toContain(slot)
  expect((await hers.send('POST', '/api/mother/call/confirm', { hold: waiting.hold, accept: true })).status).toBe(409)
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)

  // La sienne, ouverte depuis un autre appareil : un appui de plus, et c'est réservé
  const email = unknownEmail(), phone = new Client()
  await ask(next!, { email })
  await phone.link((await readMail(email, 60, mails.booking.subject))!.token)
  const mine = (await phone.send('GET', '/api/mother/call')).data as { waiting: { hold: string } }
  const answers = await Promise.all([1, 2].map(() => phone.send('POST', '/api/mother/call/confirm', { hold: mine.waiting.hold, accept: true })))
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
  expect(await db.discoveryCall.count({ where: { email, status: 'BOOKED' } })).toBe(1)
  await drop(victim.email, email, doula.email)
})

test('double authentification : rien n\'est réservé avant le second code', async ({ doula }) => {
  const [slot] = await doula.slots()
  const mother = await createUser('MOTHER')
  const { secret } = await loginDoula('DOULA', new Client(), mother)
  await forgetLastTotp(mother.id)
  await forgetPace(mother.email)
  const client = new Client()
  await ask(slot!, { email: mother.email }, client)
  const { data } = await client.code((await readMail(mother.email, 60, mails.booking.subject))!.code)
  expect(data.next).toBe(`/connexion/verification?retour=${encodeURIComponent('/espace/rendez-vous/appel')}`)
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
  for (const [method, path] of [['GET', ''], ['POST', '/confirm']] as const) expect((await client.send(method, `/api/mother/call${path}`, method === 'POST' ? { hold: randomUUID(), accept: true } : undefined)).status).toBeGreaterThanOrEqual(401)
  expect((await client.send('POST', '/api/mfa/verify', { code: totpNow(secret), returnTo: '/espace/rendez-vous/appel' })).data.next).toBe('/espace/rendez-vous/appel')
  const { waiting } = (await client.send('GET', '/api/mother/call')).data as { waiting: { hold: string } }
  expect((await client.send('POST', '/api/mother/call/confirm', { hold: waiting.hold, accept: true })).data).toEqual({ state: 'nouveau' })
  await drop(mother.email, doula.email)
})

test('heure perdue avant la confirmation : le compte s\'ouvre, l\'écran suivant propose une autre heure', async ({ doula }) => {
  const [slot, next] = await doula.slots()
  const email = unknownEmail(), client = new Client()
  await ask(slot!, { email }, client)
  const mail = (await readMail(email, 60, mails.booking.subject))!
  await forgetHolds(email)
  const winner = await bookCall(slot!, doula.id)
  expect((await client.code(mail.code)).data).toEqual({ next: '/espace/rendez-vous/appel?etat=prise' })
  expect((await client.send('GET', '/api/mother/call')).data).toEqual({ call: null, waiting: null, word: null })
  // Déjà confirmée : la seconde fois est directe
  expect((await client.send('POST', '/api/calls/book', { startsAt: next, doulaId, phone: null, timezone: 'Europe/Paris' })).data).toEqual({ status: 'booked', until: null })
  await drop(email, winner.email, doula.email)
})

test('changer d\'heure avant de confirmer : le code déjà reçu réserve la dernière choisie', async ({ doula }) => {
  const [first, second] = await doula.slots()
  const email = unknownEmail(), client = new Client()
  await ask(first!, { email }, client)
  const mail = (await readMail(email, 60, mails.booking.subject))!
  // Trop tôt pour un nouvel e-mail : la réponse est pourtant la même
  expect((await ask(second!, { email }, client)).data.status).toBe('held')
  expect(await times()).toContain(first)
  // Quelqu'un d'autre, avec la même adresse, ne change rien à son choix
  await ask((await doula.slots())[3]!, { email })
  await expect.poll(async () => JSON.stringify(await redis.hgetall(`login:request:${(await redis.zrange(`login:active:${keyedHash('email', email)}`, 0, 0))[0]}`))).toContain(second!)
  await client.code(mail.code)
  expect((await db.discoveryCall.findFirstOrThrow({ where: { email } })).startsAt.toISOString()).toBe(second)
  await drop(email, doula.email)
})

test('l\'API publique ne donne que des heures libres et des prénoms', async ({ doula }) => {
  const [slot] = await doula.slots()
  const trapped = await ask(slot!, { website: 'https://robot.example' })
  expect([trapped.status, Object.keys(trapped.data).sort()]).toEqual([200, ['status', 'until']])
  const slots = await new Client().send('GET', '/api/calls/slots')
  expect(Object.keys(slots.data)).toEqual(['doulas', 'slots'])
  expect(slots.data.doulas).toEqual([{ id: doula.id, firstName: 'Test' }])
  for (const item of slots.data.slots as object[]) expect(item).toEqual({ at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/), doulas: [0] })
  // Le robot n'a rien gardé
  expect((slots.data.slots as { at: string }[]).map(({ at }) => at)).toContain(slot)
  expect(slots.headers.get('cache-control') ?? '').not.toMatch(/public|max-age=[1-9]/)
})

test('heure modifiée dans la requête, champs en trop ou faux : refusés', async ({ doula }) => {
  const [slot] = await doula.slots()
  const time = Date.parse(slot!)
  const at = (ms: number) => new Date(ms).toISOString()
  for (const [name, startsAt] of [['décalée', at(time + 60_000)], ['passée', at(Date.now() - 24 * HOUR)], ['trop proche', at(time - 24 * HOUR)], ['trop loin', at(time + 40 * 24 * HOUR)], ['hors horaires', at(time + 12 * HOUR)]] as const) {
    const { status, data } = await ask(startsAt)
    expect([status, data.data?.code], name).toEqual([409, 'taken'])
  }
  for (const wrong of [
    { startsAt: 'demain' }, { startsAt: `${slot!.slice(0, 19)}+02:00` }, { firstName: '<img src=x>' }, { firstName: 'www.piege.fr' }, { email: 'nina' }, { email: 'a@example.com\nBcc: b@example.com' },
    { phone: 'appelle-moi' }, { timezone: 'Mars/Olympus' }, { doulaId: 'awa' }, { doulaId: undefined }, { role: 'ADMIN' }, { userId: randomUUID() }, { status: 'COMPLETED' }, { website: undefined }, { message: 'Je suis enceinte' },
    { terms: false }, { terms: undefined },
  ]) expect((await ask(slot!, wrong)).status, JSON.stringify(wrong)).toBe(400)
  // Une doula inventée répond comme une heure prise. Une autre doula est libre : elle est proposée, jamais imposée
  expect((await ask(slot!, { doulaId: randomUUID() })).data.data).toEqual({ code: 'other', doula: { id: doula.id, firstName: 'Test' } })
  // Connectée, elle ne choisit ni un autre nom, ni une autre adresse
  const { client } = await loginMother()
  expect((await ask(slot!, {}, client)).status).toBe(400)
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
})

test('deux personnes, le même créneau, en même temps : une seule le garde', async ({ doula }) => {
  const [slot] = await doula.slots()
  const results = await Promise.all(Array.from({ length: 5 }, () => ask(slot!)))
  expect(results.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409, 409])
})

test('robot qui insiste : limite par origine, par adresse, puis plafond du jour et avis à la doula', async ({ doula }) => {
  const slots = await doula.slots(), robot = newIp()
  // Cinq heures gardées pour une même origine, même en changeant de navigateur et d'adresse
  const statuses = []
  for (const slot of slots.slice(0, 7)) statuses.push((await ask(slot, {}, new Client(BASE, robot))).status)
  expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429])
  expect(await times()).not.toEqual([])

  // Deux au plus pour une même adresse : elle n'est jamais empêchée de réserver depuis chez elle
  const email = unknownEmail(), mark = keyedHash('email', email)
  for (const slot of slots.slice(5, 9)) expect((await ask(slot, { email })).status).toBe(200)
  expect((await listHolds(redis, new Date())).filter(hold => hold.email === mark)).toHaveLength(MAX_HOLDS.email)
  expect(await countMails(email)).toBeLessThanOrEqual(3)

  // Tout le reste : la page se ferme au plafond, sans rien écrire chez la doula
  for (const slot of await times()) if ((await ask(slot)).status === 409) break
  expect(await times()).toEqual([])
  expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
  await redis.del('call-holds')
  expect(await times()).not.toEqual([])

  // Douze vrais appels : la doula apprend que son plafond est atteint
  await db.doulaCalendar.update({ where: { doulaId: doula.id }, data: { maxPerDay: 20 } })
  const people = []
  for (const slot of (await doula.slots()).slice(0, MAX_NEW_CALLS)) people.push((await bookCall(slot, doula.id)).email)
  expect(await times()).toEqual([])
  const { text } = await waitMail(doula.email, 'Beaucoup de réservations')
  expect(text).toContain(`${MAX_NEW_CALLS} réservations`)
  expect(text).toContain('Annuler cet appel')
  await drop(doula.email, email, ...people)
})

test('demandes répétées avec la même adresse, depuis la même origine : arrêtées', async ({ doula }) => {
  const [slot] = await doula.slots(), email = unknownEmail(), home = new Client()
  const statuses = []
  for (let i = 0; i < 8; i++) statuses.push((await ask(new Date(Date.parse(slot!) + (i + 1) * 60_000).toISOString(), { email }, home)).status)
  expect(statuses.at(-1)).toBe(429)
  // Depuis une autre origine, elle réserve quand même
  expect((await ask(slot!, { email })).status).toBe(200)
  await drop(email)
})

test('voir, déplacer, annuler : connectée seulement, et seulement le sien', async ({ doula }) => {
  const [first, second, third] = await doula.slots()
  const mine = await bookCall(first!, doula.id), hers = await bookCall(second!, doula.id)
  const { client } = mine
  const { data } = await client.send('GET', '/api/mother/call')
  expect(data.call).toMatchObject({ id: mine.call.id, startsAt: first, canChange: true, doula: 'Test' })
  expect(JSON.stringify(data)).not.toMatch(new RegExp(`${hers.email}|${hers.call.id}|visio\\.example`))
  for (const [path, body] of [['move', { startsAt: third, doulaId }], ['cancel', {}]] as const) {
    expect((await new Client().send('POST', `/api/mother/call/${path}`, body)).status, path).toBe(401)
    // Un identifiant ajouté est refusé : le serveur trouve lui-même le sien
    expect((await client.send('POST', `/api/mother/call/${path}`, { ...body, id: hers.call.id })).status, path).toBe(400)
  }
  // Les anciennes routes à jeton n'existent plus
  for (const path of ['open', 'move', 'cancel']) expect((await new Client().send('POST', `/api/calls/${path}`, { token: 'a'.repeat(43) })).status, path).toBeGreaterThanOrEqual(401)

  expect((await client.send('POST', '/api/mother/call/move', { doulaId, startsAt: second })).data.data?.code).toBe('taken')
  expect((await client.send('POST', '/api/mother/call/move', { doulaId, startsAt: third })).status).toBe(200)
  expect((await client.send('POST', '/api/mother/call/cancel', {})).status).toBe(200)
  expect((await client.send('POST', '/api/mother/call/cancel', {})).status).toBe(409)
  expect((await client.send('POST', '/api/mother/call/move', { doulaId, startsAt: first })).status).toBe(409)
  expect((await db.discoveryCall.findUniqueOrThrow({ where: { id: hers.call.id } }))).toMatchObject({ status: 'BOOKED', startsAt: new Date(second!) })
  await drop(mine.email, hers.email, doula.email)
})

test('espace de la doula : fermé aux mères, et aux autres doulas', async ({ doula }) => {
  const [slot] = await doula.slots()
  const { email, call: { id }, client: mother } = await bookCall(slot!, doula.id)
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
  await drop(email, doula.email)
})

test('journaux : ni prénom, ni e-mail, ni numéro, ni code', async ({ doula }) => {
  const server = await startServer(3112)
  try {
    const [slot, next] = await doula.slots()
    const email = unknownEmail(), client = new Client(server.url, newIp())
    await askCall(client, slot!, doulaId, { email, firstName: 'Philomène', phone: '+33612345678' })
    const { code, token } = (await readMail(email, 60, mails.booking.subject))!
    await client.code(code)
    await client.send('POST', '/api/mother/call/move', { doulaId, startsAt: next })
    await client.send('POST', '/api/mother/call/cancel', {})
    await raw(`/mon-appel/${token}`, { base: server.url, ip: '127.0.0.1' })
    await expect.poll(() => server.output()).toContain('call_cancelled')
    const output = server.output()
    for (const line of ['call_held', 'call_booked', 'call_moved']) expect(output).toContain(line)
    for (const secret of [email, 'Philomène', '612345678', token]) expect(output).not.toContain(secret)
    await drop(email, doula.email)
  }
  finally {
    server.stop()
  }
})

test('origine étrangère refusée', async () => {
  for (const path of ['/api/calls/book', '/api/mother/call/confirm', '/api/mother/call/move', '/api/mother/call/cancel']) expect((await new Client(BASE).send('POST', path, {}, { origin: 'https://piege.example' })).status, path).toBe(403)
})
