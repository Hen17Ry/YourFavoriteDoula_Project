import { createHash, randomUUID } from 'node:crypto'
import { AccessToken } from 'livekit-server-sdk'
import { db } from '../db/factories'
import { BASE, loginDoula, loginMother, raw } from './client'
import { makeMeeting } from './room'
import { TEST_ROOMS } from './server'
import { expect, test } from './test'

const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret, LIVEKIT_URL: service } = TEST_ROOMS
type Sent = Awaited<ReturnType<Awaited<ReturnType<typeof loginMother>>['client']['send']>>
const code = ({ status, data }: Sent) => [status, (data.data as { code?: string } | undefined)?.code]
const read = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { sub: string, exp: number, video: Record<string, unknown> }

/** Une annonce signée comme le vrai service, ou presque. */
async function announce(body: string, { signed = body, by = secret } = {}) {
  const token = new AccessToken(key, by, { ttl: 60 })
  token.sha256 = createHash('sha256').update(signed).digest('base64')
  return fetch(`${service.replace('7890', '3100')}/api/rooms/event`, { method: 'POST', body, headers: { 'authorization': await token.toJwt(), 'content-type': 'application/webhook+json' } })
}

test('un jeton : une personne, une salle, deux minutes, aucun droit sur le service', async () => {
  const { id, doula, mothers } = await makeMeeting('appointment'), mother = mothers[0]!.client
  expect((await mother.send('POST', '/api/mother/room/enter', { id })).data).toEqual({ status: 'waiting' })
  const opened = (await doula.client.send('POST', '/api/doula/room/enter', { id })).data as { token: string, url: string }
  // Un jeton n'est pas une présence : la doula n'est pas encore dans la salle, la mère attend
  expect((await mother.send('POST', '/api/mother/room/enter', { id })).data).toEqual({ status: 'waiting' })
  const claims = read(opened.token)
  expect(claims.exp * 1000 - Date.now()).toBeLessThanOrEqual(121_000)
  expect(JSON.stringify(claims)).not.toMatch(new RegExp(`${id}|${doula.user.id}|${mothers[0]!.user.id}|@|Rendez|appointment`, 'i'))
  // Même la doula n'administre rien avec : ni liste, ni fermeture, ni micro allumé, ni enregistrement
  for (const [path, body] of [['RoomService/ListRooms', {}], ['RoomService/ListParticipants', { room: claims.video.room }], ['RoomService/DeleteRoom', { room: claims.video.room }], ['RoomService/MutePublishedTrack', { room: claims.video.room, identity: claims.sub, trackSid: 'TR_x', muted: false }], ['Egress/StartRoomCompositeEgress', { roomName: claims.video.room }]] as const) {
    const answer = await fetch(`${service}/twirp/livekit.${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'authorization': `Bearer ${opened.token}`, 'content-type': 'application/json' } })
    expect([401, 403], path).toContain(answer.status)
  }
  // Rien dans la page ni dans la réponse ne donne la clé du service
  expect(JSON.stringify(opened)).not.toContain(secret)
})

test('l\'administration du service vidéo n\'est pas joignable depuis le site', async () => {
  // Même avec un vrai jeton d'administration, signé par la bonne clé, aucun chemin n'y mène
  const token = new AccessToken(key, secret, { ttl: 60 })
  token.addGrant({ roomList: true, roomAdmin: true })
  const headers = { 'authorization': `Bearer ${await token.toJwt()}`, 'content-type': 'application/json' }, list = 'twirp/livekit.RoomService/ListRooms'
  // La preuve que ce jeton marche, à l'intérieur de la machine
  expect(await (await fetch(`${service}/${list}`, { method: 'POST', body: '{}', headers })).json()).toHaveProperty('rooms')
  for (const path of [`/${list}`, `/rtc/../${list}`, `/rtc%2f..%2f${list}`, `/rtc/%2e%2e/${list}`, `/rtc//..//${list}`, `/rtc/${list}`, `/rtc/..\\${list}`, '/debug/pprof/', '/metrics']) {
    const { status, body } = await raw(path, { method: 'POST', body: '{}', headers })
    expect([status >= 400, body.includes('"rooms"')], path).toEqual([true, false])
  }
})

test('ni l\'administrateur, ni la relectrice, ni une autre mère, ni une autre doula', async () => {
  const { id, doula } = await makeMeeting('appointment'), admin = await loginDoula('ADMIN'), mother = await loginMother(), other = await loginDoula()
  await doula.client.send('POST', '/api/doula/room/enter', { id })
  for (const side of ['mother', 'doula']) {
    expect((await admin.client.send('GET', `/api/${side}/room?id=${id}`)).status).toBe(403)
    expect((await admin.client.send('POST', `/api/${side}/room/enter`, { id })).status).toBe(403)
  }
  expect((await mother.client.send('POST', '/api/mother/room/enter', { id })).status).toBe(404)
  expect((await other.client.send('POST', '/api/doula/room/enter', { id })).status).toBe(404)
  expect((await other.client.send('POST', '/api/doula/room/end', { id })).status).toBe(404)
  // Un numéro inconnu répond exactement pareil
  const unknown = await mother.client.send('POST', '/api/mother/room/enter', { id: randomUUID() }), theirs = await mother.client.send('POST', '/api/mother/room/enter', { id })
  expect([unknown.status, JSON.stringify(unknown.data)]).toEqual([theirs.status, JSON.stringify(theirs.data)])
  expect((await db.room.findFirstOrThrow({ where: { appointmentId: id } })).endedAt).toBeNull()
})

test('trop tôt, annulé, suspendue : aucun jeton', async () => {
  const early = await makeMeeting('appointment', { start: 12 })
  expect(code(await early.doula.client.send('POST', '/api/doula/room/enter', { id: early.id }))).toEqual([409, 'room-closed'])
  const late = await makeMeeting('appointment')
  await db.appointment.update({ where: { id: late.id }, data: { status: 'CANCELLED' } })
  for (const [client, side] of [[late.doula.client, 'doula'], [late.mothers[0]!.client, 'mother']] as const) expect(code(await client.send('POST', `/api/${side}/room/enter`, { id: late.id }))).toEqual([409, 'room-closed'])
  const suspended = await makeMeeting('appointment', { status: 'SUSPENDED' })
  expect((await suspended.mothers[0]!.client.send('POST', '/api/mother/room/enter', { id: suspended.id })).status).toBe(404)
})

test('annonces : signature vérifiée, une seule fois chacune', async () => {
  const { id, doula } = await makeMeeting('appointment')
  await doula.client.send('POST', '/api/doula/room/enter', { id })
  const room = await db.room.findFirstOrThrow({ where: { appointmentId: id }, include: { members: true } }), eventId = randomUUID()
  const body = JSON.stringify({ event: 'participant_joined', id: eventId, createdAt: String(Math.floor(Date.now() / 1000)), room: { name: room.name }, participant: { identity: room.members[0]!.identity } })
  const joined = async () => (await db.roomMember.findFirstOrThrow({ where: { roomId: room.id } })).joinedAt
  for (const options of [{ by: 'x'.repeat(40) }, { signed: `${body} ` }]) expect((await announce(body, options)).status).toBe(400)
  expect((await fetch(`${service.replace('7890', '3100')}/api/rooms/event`, { method: 'POST', body })).status).toBe(400)
  expect(await joined()).toBeNull()
  expect(await Promise.all([1, 2, 3].map(async () => (await announce(body)).status))).toEqual([200, 200, 200])
  expect(await joined()).not.toBeNull()
  expect(await db.roomEvent.count({ where: { id: eventId } })).toBe(1)
  // Une salle inconnue : même réponse, rien d'écrit
  const other = body.replace(room.name, 'inconnue').replace(eventId, randomUUID())
  expect((await announce(other)).status).toBe(200)
})

test('caméra et micro : permis par les en-têtes de la seule page d\'appel', async ({ request }) => {
  const { id, doula, mothers } = await makeMeeting('appointment')
  const open = async (client: typeof doula.client, path: string) => (await request.get(path, { headers: { cookie: `__Host-session=${client.session}` } })).headers()
  const mother = await open(mothers[0]!.client, `/espace/appel/${id}`), host = await open(doula.client, `/doula/appel/${id}`), plain = await open(mothers[0]!.client, '/espace')
  expect(mother['permissions-policy']).toContain('camera=(self), display-capture=()')
  expect(host['permissions-policy']).toContain('camera=(self), display-capture=(self)')
  expect(plain['permissions-policy']).toContain('camera=(), display-capture=(), geolocation=(), microphone=()')
  expect(mother['content-security-policy']).toContain(`connect-src 'self' ${TEST_ROOMS.LIVEKIT_PUBLIC_URL} ${BASE}`)
  expect(plain['content-security-policy']).toContain('connect-src \'self\';')
  // Une page d'appel qui n'est pas la sienne n'ouvre rien
  const stranger = await loginMother()
  expect((await open(stranger.client, `/espace/appel/${id}`))['permissions-policy']).toContain('camera=()')
})

test('enregistrement : sans service prêt, le réglage refuse de s\'allumer, et rien n\'apparaît dans l\'appel', async () => {
  const { client } = await loginDoula('ADMIN'), { id, doula, mothers } = await makeMeeting('appointment')
  expect((await client.send('GET', '/api/admin/settings')).data).toMatchObject({ isRecorderReady: false })
  const answer = await client.send('PUT', '/api/admin/settings', { recording: true })
  expect([answer.status, answer.data.data]).toEqual([409, { code: 'recorder' }])
  for (const days of [0, 91, 1.5]) expect((await client.send('PUT', '/api/admin/settings', { recordingDays: days })).status).toBe(400)
  for (const [person, side] of [[doula, 'doula'], [mothers[0]!, 'mother']] as const) expect((await person.client.send('GET', `/api/${side}/room?id=${id}`)).data).toMatchObject({ recording: null })
  // Accepter demande la version exacte du texte affiché
  for (const body of [{ id, action: 'accept' }, { id, action: 'accept', version: 'enregistrement-0' }]) expect((await mothers[0]!.client.send('POST', '/api/mother/room/recording', body)).status).toBe(400)
  expect((await client.send('GET', `/api/recordings/file?id=${id}`)).status, 'jamais l\'administrateur').toBe(403)
})
