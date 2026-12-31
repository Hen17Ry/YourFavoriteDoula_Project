import { randomUUID } from 'node:crypto'
import { randomToken, sha256 } from '../../server/utils/crypto'
import { createSession } from '../../server/utils/sessions'
import { createUser, db, giveProgram, redis } from '../db/factories'
import { Client, loginDoula, loginMother, raw } from './client'
import { BASE } from './server'
import { expect, test } from './test'

const endpoint = () => `https://fcm.googleapis.com/fcm/send/${randomUUID()}`

test('personne d\'autre ne lève la pause ni n\'en trouve la raison', async () => {
  const { client, user } = await loginMother(), doula = await loginDoula(), other = await loginDoula(), admin = await loginDoula('ADMIN')
  const { enrollment } = await giveProgram(user.id, { doulaId: doula.user.id })
  // Aucun champ ne peut porter une raison
  for (const body of [{}, { contact: 'oui' }, { contact: true, reason: 'x' }, { contact: true, userId: user.id }]) expect((await client.send('POST', '/api/mother/pause', body)).status).toBe(400)
  expect((await client.send('POST', '/api/mother/pause', { contact: true })).status).toBe(200)
  for (const someone of [doula, other, admin]) {
    for (const method of ['GET', 'POST', 'DELETE']) expect((await someone.client.send(method, '/api/mother/pause', method === 'GET' ? undefined : { contact: true, userId: user.id })).status).toBe(403)
  }
  expect((await new Client().send('DELETE', '/api/mother/pause', {})).status).toBe(401)
  // Une autre mère ne reprend que la sienne
  await (await loginMother()).client.send('DELETE', '/api/mother/pause', { userId: user.id })
  expect((await db.journey.findUniqueOrThrow({ where: { userId: user.id } })).pausedAt).toBeTruthy()

  expect((await doula.client.send('GET', `/api/doula/clients/detail?id=${enrollment.id}`)).data).toMatchObject({ pause: { contact: true } })
  expect((await other.client.send('GET', `/api/doula/clients/detail?id=${enrollment.id}`)).status).toBe(404)
  // La session de la mère le dit, celle des autres n'en parle pas
  expect((await client.send('GET', '/api/session')).data).toMatchObject({ paused: true })
  // Le second code n'est pas encore donné : la session ne dit rien de la pause
  const half = new Client()
  half.cookies.set('__Host-session', (await createSession(redis, { userId: user.id, role: 'MOTHER', stage: 'verify' })).token)
  expect((await half.send('GET', '/api/session')).data).toEqual({ stage: 'verify', role: 'MOTHER', paused: false })
  expect((await client.send('DELETE', '/api/mother/pause', {})).status).toBe(200)
  expect((await client.send('GET', '/api/session')).data).toMatchObject({ paused: false })
})

test('désinscription : une visite ne fait rien, la messagerie envoie un POST, sans connexion ni cookie', async () => {
  const user = await createUser(), token = randomToken(), path = `/api/messages/unsubscribe?jeton=${token}`
  await db.messagePreference.create({ data: { userId: user.id, choice: 'EMAIL', weekday: 2, moment: 'MORNING' } })
  await db.weeklyMessageDelivery.create({ data: { userId: user.id, channel: 'EMAIL', status: 'SENT', tokenHash: sha256(token) } })
  const choice = async () => (await db.messagePreference.findUniqueOrThrow({ where: { userId: user.id } })).choice
  for (const method of ['GET', 'HEAD', 'OPTIONS']) expect([401, 404, 405], method).toContain((await raw(path, { method })).status)
  await raw('/arret-messages', { headers: { 'user-agent': 'LinkScanner' } })
  expect(await choice()).toBe('EMAIL')
  const headers = { 'content-type': 'application/x-www-form-urlencoded' }, body = 'List-Unsubscribe=One-Click'
  const unknown = await raw(`/api/messages/unsubscribe?jeton=${randomToken()}`, { method: 'POST', headers, body })
  expect(await choice()).toBe('EMAIL')
  const known = await raw(path, { method: 'POST', headers, body })
  expect([known.status, known.body]).toEqual([unknown.status, unknown.body])
  expect(known.status).toBe(200)
  expect(known.headers.get('set-cookie')).toBeNull()
  expect(await choice()).toBe('NONE')
})

test('notifications : seulement les services connus, et l\'abonnement part avec la session', async () => {
  const { client, user } = await loginMother()
  for (const url of ['https://127.0.0.1/x', 'https://localhost:3100/', 'http://fcm.googleapis.com/x', 'https://exemple.fr/', 'https://fcm.googleapis.com:6379/x']) expect((await client.send('POST', '/api/account/device', { endpoint: url })).status, url).toBe(400)
  const count = () => db.pushSubscription.count({ where: { userId: user.id } })
  const save = async (who = client) => expect((await who.send('POST', '/api/account/device', { endpoint: endpoint() })).status).toBe(200)
  await save()
  expect(await count()).toBe(1)
  // Le message de la semaine par e-mail : les rappels d'appel de cet appareil restent. Il se retire à part
  await client.send('PUT', '/api/mother/weekly', { choice: 'EMAIL', weekday: 2, moment: 'NOON' })
  expect(await count()).toBe(1)
  const { endpoint: mine } = await db.pushSubscription.findFirstOrThrow({ where: { userId: user.id } }), { client: stranger } = await loginMother()
  await stranger.send('DELETE', '/api/account/device', { endpoint: mine })
  expect(await count(), 'une autre ne retire rien').toBe(1)
  await client.send('DELETE', '/api/account/device', { endpoint: mine })
  expect(await count()).toBe(0)
  // Puis la pause, puis la déconnexion
  await save()
  await client.send('POST', '/api/mother/pause', { contact: true })
  expect(await count()).toBe(0)
  expect((await client.send('POST', '/api/account/device', { endpoint: endpoint() })).status, 'refusé en pause').toBe(409)
  await client.send('DELETE', '/api/mother/pause', {})
  await save()
  await client.send('POST', '/api/auth/logout', {})
  expect(await count()).toBe(0)
  // Un abonnement repris par une autre personne sur le même appareil change de propriétaire
  const [a, b] = [await loginMother(), await loginMother()], shared = endpoint()
  for (const { client: someone } of [a, b]) await someone.send('POST', '/api/account/device', { endpoint: shared })
  expect(await db.pushSubscription.findMany({ where: { endpoint: shared }, select: { userId: true } })).toEqual([{ userId: b.user.id }])
})

test('service worker, manifeste et page des numéros : servis sans donnée, jamais gardés trop longtemps', async () => {
  const worker = await raw('/sw.js')
  expect(worker.headers.get('content-type')).toContain('text/javascript')
  expect(worker.headers.get('cache-control')).toMatch(/no-store|no-cache/)
  const page = await raw('/numeros')
  const nonce = page.body.match(/<style nonce="([^"]+)"/)![1]!
  expect(page.headers.get('content-security-policy')).toContain(`'nonce-${nonce}'`)
  expect(page.headers.get('x-robots-tag')).toContain('noindex')
  expect(page.body).not.toMatch(/<script|<img|https?:\/\//)
  const manifest = await raw('/app.webmanifest')
  expect(manifest.status).toBe(200)
  const { start_url, display, icons } = JSON.parse(manifest.body)
  expect([start_url, display]).toEqual(['/espace', 'standalone'])
  for (const { src } of icons) expect((await raw(src)).status, src).toBe(200)
  expect((await raw('/')).body).toContain('rel="manifest"')
  expect((await raw('/', { base: BASE })).headers.get('content-security-policy')).toContain('worker-src \'self\'')
})
