import { randomBytes, randomUUID } from 'node:crypto'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { MESSAGE_MAX } from '../../shared/utils/messages'
import { createCallDoula, createMessage, createOffer, createUser, db, giveProgram, redis } from '../db/factories'
import { Client, dropMails, loginDoula, loginMother, readMail } from './client'
import { startServer } from './server'
import { test as shared } from './agenda'
import { expect, test as plain } from './test'

const MINUTE = 60_000, DAY = 86_400_000
const after = (ms: number) => new Date(Date.now() + ms)

async function follow(motherId: string, doulaId: string, data: { status?: 'SUSPENDED', endsAt?: Date } = {}) {
  const offer = await createOffer()
  return db.enrollment.create({ data: { userId: motherId, offerId: offer.id, doulaId, includedAppointments: 5, startsAt: after(-DAY), endsAt: after(150 * DAY), ...data } })
}
const put = (enrollmentId: string, doulaId: string, startsAt: Date) => db.appointment.create({ data: { enrollmentId, doulaId, startsAt, endsAt: new Date(startsAt.getTime() + 90 * MINUTE) } })

plain('doula A devant les messages, les rendez-vous et les séances de la doula B', async () => {
  const [a, b, mother] = [await loginDoula(), await loginDoula(), await createUser()]
  const access = await follow(mother.id, b.user.id), appointment = await put(access.id, b.user.id, after(3 * DAY))
  await createMessage({ motherId: mother.id, doulaId: b.user.id, senderId: mother.id, text: 'CONFIDENCE-B' })
  const { cohort } = await giveProgram((await createUser()).id, { type: 'GROUP', doulaId: b.user.id, firstSession: after(5 * DAY) })
  const session = await db.cohortSession.findFirstOrThrow({ where: { cohortId: cohort!.id } })
  expect(JSON.stringify((await b.client.send('GET', `/api/doula/messages/thread?id=${access.id}`)).data)).toContain('CONFIDENCE-B')

  const invented = randomUUID(), asOf = new Date().toISOString()
  // La même réponse que pour un numéro inventé, au mot près
  const [theirs, nothing] = [await a.client.send('GET', `/api/doula/messages/thread?id=${access.id}`), await a.client.send('GET', `/api/doula/messages/thread?id=${invented}`)]
  expect(theirs.status).toBe(404)
  expect(JSON.stringify(theirs.data).replaceAll(access.id, invented)).toBe(JSON.stringify(nothing.data))
  for (const [method, path, body] of [
    ['POST', 'messages', { id: access.id, sendId: randomUUID(), text: 'Intruse' }], ['POST', 'messages/read', { id: access.id, asOf }], ['POST', 'messages/settle', { id: access.id, asOf }],
    ['POST', 'agenda/mark', { id: appointment.id, status: 'CANCELLED' }], ['POST', 'agenda/move', { id: appointment.id, at: after(4 * DAY).toISOString() }], ['POST', 'agenda/cancel', { id: appointment.id }],
    ['POST', 'agenda/reopen', { id: access.id }], ['POST', 'sessions/cancel', { id: session.id }], ['POST', 'sessions/move', { id: session.id, day: after(9 * DAY).toISOString().slice(0, 10), minute: 600 }],
    ['GET', `agenda/slots?id=${appointment.id}`, undefined],
  ] as const) expect((await a.client.send(method, `/api/doula/${path}`, body)).status, path).toBe(404)
  expect((await a.client.send('GET', `/doula/messages/${access.id}`)).status).toBe(404)
  for (const path of ['/api/doula/messages', '/api/doula/agenda', '/api/doula/overview', '/doula/messages', '/doula/agenda']) {
    expect(JSON.stringify((await a.client.send('GET', path)).data), path).not.toMatch(new RegExp(`CONFIDENCE|${access.id}|${appointment.id}`))
  }
  expect((await a.client.send('POST', '/api/doula/messages', { id: access.id, sendId: randomUUID(), text: 'x', doulaId: b.user.id })).status).toBe(400)
  expect(await db.message.count({ where: { motherId: mother.id } })).toBe(1)
  expect((await db.message.findFirstOrThrow({ where: { motherId: mother.id } })).readAt).toBeNull()
  expect(await db.appointment.findUniqueOrThrow({ where: { id: appointment.id } })).toMatchObject({ status: 'SCHEDULED', moves: 0 })
  expect((await db.cohortSession.findUniqueOrThrow({ where: { id: session.id } })).status).toBe('SCHEDULED')
})

shared('changement de doula : l\'ancienne ne voit plus rien, la nouvelle seulement avec un accord, retiré aussitôt', async ({ agenda: _ }) => {
  const { client, user } = await loginMother(), [before, next, admin] = [await loginDoula(), await loginDoula(), await loginDoula('ADMIN')]
  const access = await follow(user.id, before.user.id), thread = `/api/doula/messages/thread?id=${access.id}`
  await client.send('POST', '/api/mother/messages', { doulaId: before.user.id, sendId: randomUUID(), text: 'ANCIEN-ECHANGE' })
  expect((await admin.client.send('POST', '/api/admin/clients/reassign', { id: access.id, doulaId: next.user.id, appointments: [] })).status).toBe(200)

  // Même session, l'instant d'après
  expect((await before.client.send('GET', thread)).status).toBe(404)
  expect((await before.client.send('GET', `${thread}&old=1`)).status).toBe(404)
  expect((await before.client.send('POST', '/api/doula/messages', { id: access.id, sendId: randomUUID(), text: 'Encore moi' })).status).toBe(404)
  // La mère non plus n'écrit plus à l'ancienne
  expect((await client.send('POST', '/api/mother/messages', { doulaId: before.user.id, sendId: randomUUID(), text: 'x' })).status).toBeGreaterThanOrEqual(400)
  const fresh = await next.client.send('GET', thread)
  expect(fresh.status).toBe(200)
  expect(JSON.stringify(fresh.data)).not.toContain('ANCIEN-ECHANGE')
  expect((await next.client.send('GET', `${thread}&old=1`)).status).toBe(404)
  const share = (on: boolean, doulaId = next.user.id) => client.send('PUT', '/api/mother/messages/share', { doulaId, on })
  // On ne partage qu'avec sa doula actuelle
  expect((await share(true, before.user.id)).status).toBeGreaterThanOrEqual(400)
  expect((await share(true)).status).toBe(200)
  expect(JSON.stringify((await next.client.send('GET', `${thread}&old=1`)).data)).toContain('ANCIEN-ECHANGE')
  expect((await before.client.send('GET', `${thread}&old=1`)).status).toBe(404)
  expect((await share(false)).status).toBe(200)
  expect((await next.client.send('GET', `${thread}&old=1`)).status).toBe(404)
  await Promise.all([user.email, before.user.email, next.user.email].map(dropMails))
})

plain('page d\'appel : trop tôt, à l\'heure, trop tard, suspendue, autre groupe', async () => {
  const { client, user } = await loginMother(), other = await loginMother()
  const { cohort, enrollment } = await giveProgram(user.id, { type: 'GROUP', firstSession: after(30 * MINUTE) })
  await giveProgram(other.user.id, { type: 'GROUP', firstSession: after(3 * DAY) })
  const { id } = await db.cohortSession.findFirstOrThrow({ where: { cohortId: cohort!.id, position: 1 } })
  const room = `/espace/appel/${id}`, isOpen = `"joinUrl":"${room}"`
  const seen = async (who: Client) => {
    let found = 0
    for (const path of ['/api/mother/agenda', '/api/mother/overview', '/api/mother/program', '/espace', '/espace/rendez-vous', '/espace/programme']) {
      const { data } = await who.send('GET', path)
      const text = JSON.stringify(data)
      // Le lien externe de la doula n'arrive plus nulle part ici
      expect(text).not.toContain('visio.example.com')
      if (path.startsWith('/api') ? text.includes(isOpen) : text.includes(fr.agenda.join) || text.includes(fr.mother.event.joinsession)) found++
    }
    return found
  }
  const at = (from: number, to: number) => db.cohortSession.update({ where: { id }, data: { startsAt: after(from * MINUTE), endsAt: after(to * MINUTE) } })
  expect(await seen(client)).toBe(0)
  await at(9, 69)
  expect(await seen(client)).toBe(4)
  expect(await seen(other.client)).toBe(0)
  await db.enrollment.update({ where: { id: enrollment.id }, data: { status: 'SUSPENDED' } })
  expect(await seen(client)).toBe(0)
  await db.enrollment.update({ where: { id: enrollment.id }, data: { status: 'ACTIVE' } })
  await at(-61, -1)
  expect(await seen(client)).toBe(0)
})

plain('rendez-vous : fin d\'accès, suspension, heure inventée, rendez-vous d\'une autre', async () => {
  const doula = await createCallDoula(), { client, user } = await loginMother(), other = await loginMother()
  const access = await follow(user.id, doula.id), theirs = await put((await follow(other.user.id, doula.id)).id, doula.id, after(5 * DAY))
  const book = async (at: string) => (await client.send('POST', '/api/mother/agenda/book', { at }))
  const slots = async () => (await client.send('GET', '/api/mother/agenda/slots'))
  const free = (await slots()).data.slots as string[]
  expect(free.length).toBeGreaterThan(0)
  expect((await book(after(4 * DAY + 7 * MINUTE).toISOString())).status).toBe(409)
  expect((await client.send('POST', '/api/mother/agenda/book', { at: free[0], doulaId: doula.id })).status).toBe(400)
  for (const [path, body] of [['move', { id: theirs.id, at: free[0] }], ['cancel', { id: theirs.id }]] as const) expect((await client.send('POST', `/api/mother/agenda/${path}`, body)).status, path).toBe(404)
  for (const data of [{ status: 'SUSPENDED' as const }, { status: 'ACTIVE' as const, endsAt: after(DAY) }, { endsAt: after(-MINUTE) }]) {
    await db.enrollment.update({ where: { id: access.id }, data })
    expect((await book(free.at(-1)!)).status, JSON.stringify(data)).toBeGreaterThanOrEqual(400)
  }
  expect(await db.appointment.count({ where: { enrollmentId: access.id } })).toBe(0)
  await db.user.update({ where: { id: doula.id }, data: { staffStatus: 'DISABLED' } })
})

plain('message : en double, piégé, trop long, vide, sans session ; ni la base, ni Redis, ni l\'e-mail ne le montrent', async () => {
  const { client, user } = await loginMother(), doula = await loginDoula(), admin = await loginDoula('ADMIN')
  const access = await follow(user.id, doula.user.id)
  const send = (text: unknown, sendId = randomUUID()) => client.send('POST', '/api/mother/messages', { doulaId: doula.user.id, sendId, text })
  const sendId = randomUUID()
  const twins = await Promise.all([1, 2, 3].map(() => send('PHRASE-SECRETE <script>alert(1)</script>', sendId)))
  expect(twins.map(({ status }) => status)).toEqual([200, 200, 200])
  expect(await db.message.count({ where: { motherId: user.id } })).toBe(1)
  for (const text of ['', '   \n ', 'a'.repeat(MESSAGE_MAX + 1), 42, null]) expect((await send(text)).status).toBe(400)
  expect((await send('é'.repeat(MESSAGE_MAX))).status).toBe(200)
  expect((await new Client().send('POST', '/api/mother/messages', { doulaId: doula.user.id, sendId, text: 'x' })).status).toBe(401)
  // Dans la page, la balise reste du texte
  const { data } = await doula.client.send('GET', `/doula/messages/${access.id}`)
  expect(JSON.stringify(data)).toContain('PHRASE-SECRETE')
  expect(String(data)).not.toContain('<script>alert(1)')

  // L'administrateur cherche : tables, Redis, pages, e-mail
  const rows = await db.$queryRaw<{ row: string }[]>`SELECT row_to_json(m)::text AS row FROM messages m WHERE mother_id = ${user.id}::uuid
    UNION ALL SELECT row_to_json(n)::text FROM account_notices n UNION ALL SELECT row_to_json(a)::text FROM admin_events a`
  expect(rows.length).toBeGreaterThan(0)
  expect(rows.map(({ row }) => row).join()).not.toMatch(/PHRASE|SECRETE/)
  // Les autres tests remplissent la même base Redis : tout est lu d'un coup
  const dump = await Promise.all((await redis.keys('*')).map(async (key) => {
    const type = await redis.type(key)
    return [key, type === 'hash' ? await redis.hgetall(key) : type === 'string' ? await redis.get(key) : type === 'zset' ? await redis.zrange(key, 0, -1) : type === 'set' ? await redis.smembers(key) : type === 'list' ? await redis.lrange(key, 0, -1) : '']
  }))
  expect(dump.length).toBeGreaterThan(0)
  expect(JSON.stringify(dump)).not.toMatch(/PHRASE|SECRETE/)
  for (const path of [`/api/doula/messages/thread?id=${access.id}`, '/api/doula/messages', '/api/mother/messages', `/api/mother/messages?doula=${doula.user.id}`]) expect((await admin.client.send('GET', path)).status, path).toBe(403)
  expect((await admin.client.send('GET', `/doula/messages/${access.id}`)).status).toBe(404)
  const mail = await readMail(doula.user.email).catch(() => null)
  if (mail) expect(mail.text).not.toMatch(/PHRASE|Test/)
  await dropMails(doula.user.email)
})

plain('clé des messages absente, fausse ou rétablie : erreur claire, rien de perdu ni affiché', async () => {
  const doula = await createUser('DOULA'), key = () => randomBytes(32).toString('base64')
  await expect(startServer(3141, { MESSAGE_KEY: '' })).rejects.toThrow('MESSAGE_KEY')
  const text = 'TEXTE-PROTEGE'
  const server = await startServer(3142, { MESSAGE_KEY: key(), MESSAGE_KEY_OLD: '' })
  const { client, user } = await loginMother(new Client(server.url))
  await follow(user.id, doula.id)
  await createMessage({ motherId: user.id, doulaId: doula.id, senderId: user.id, text })
  const read = await client.send('GET', '/api/mother/messages')
  expect(read.status).toBe(503)
  expect(JSON.stringify(read.data)).not.toMatch(/TEXTE|sealed|decrypt|MESSAGE_KEY/)
  const page = await client.send('GET', '/espace/messages')
  expect(page.status).toBeGreaterThanOrEqual(500)
  expect(JSON.stringify(page.data)).not.toMatch(/TEXTE|decrypt/)
  // Rien ne s'écrit avec une clé qui ne relit pas le reste
  expect((await client.send('POST', '/api/mother/messages', { doulaId: doula.id, sendId: randomUUID(), text: 'Perdu ?' })).status).toBe(503)
  // Le reste du site marche
  expect((await client.send('GET', '/api/mother/agenda')).status).toBe(200)
  server.stop()
  expect(server.output()).toMatch(/MESSAGE_KEY/)
  expect(server.output()).not.toMatch(/TEXTE|@example/)
  expect(await db.message.count({ where: { motherId: user.id } })).toBe(1)

  const again = await startServer(3143), back = new Client(again.url)
  await back.login(user.email)
  expect(JSON.stringify((await back.send('GET', '/api/mother/messages')).data)).toContain(text)
  again.stop()
  expect(again.output()).not.toMatch(/TEXTE/)
})
