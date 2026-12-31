import { randomBytes, randomUUID } from 'node:crypto'
import { access, mkdtemp, readdir, readFile, rm, truncate, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { buildExport } from '../../server/utils/export'
import { readSealed, sealFile } from '../../server/utils/rooms/recording-file'
import { answerRecording, askRecording, listRecordings, openRecording, readRecording, removeRecording, sealedFile, stopRecording, sweepRecordings } from '../../server/utils/rooms/recordings'
import { enterRoom } from '../../server/utils/rooms/rooms'
import type { Caller } from '../../server/utils/rooms/seats'
import { createCallDoula, createUser, db, disconnect, redis } from './factories'
import { fakeRooms } from './rooms'

const site = vi.hoisted(() => ({ rooms: null as unknown }))
vi.mock('../../server/utils/rooms', () => ({ hasRooms: () => site.rooms !== null, useRooms: () => site.rooms }))

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE
const start = new Date(Math.ceil((Date.now() + 50 * DAY) / MINUTE) * MINUTE), at = (minutes: number) => new Date(start.getTime() + minutes * MINUTE)
const mum = (userId: string) => ({ userId, role: 'MOTHER' as const }), host = (userId: string) => ({ userId, role: 'DOULA' as const })
const exists = (path: string) => access(path).then(() => true, () => false)
const allow = (isOn: boolean) => db.setting.upsert({ where: { id: 1 }, create: { id: 1, recordingEnabledAt: isOn ? new Date() : null }, update: { recordingEnabledAt: isOn ? new Date() : null } })

let folder = ''
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'sons-'))
  // Jamais les fichiers du développement
  process.env.FILES_DIR = join(folder, 'gardes')
})
beforeEach(() => allow(true))
afterAll(async () => {
  await allow(false)
  await rm(folder, { recursive: true, force: true })
  await disconnect()
})

/** Un rendez-vous, la doula et la mère toutes les deux dans la salle. */
async function together() {
  const doula = await createCallDoula(), mother = await createUser(), fake = fakeRooms(folder)
  const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'INDIVIDUAL', priceCents: 100, includedAppointments: 5 } })
  const access = await db.enrollment.create({ data: { userId: mother.id, doulaId: doula.id, offerId: offer.id, startsAt: at(-2 * 1440), endsAt: at(60 * 1440), includedAppointments: 5 } })
  const { id } = await db.appointment.create({ data: { enrollmentId: access.id, doulaId: doula.id, startsAt: start, endsAt: at(90) } })
  for (const who of [host(doula.id), mum(mother.id)]) expect((await enterRoom(db, fake.rooms, who, id, start)).status).toBe('ready')
  const room = await db.room.findFirstOrThrow({ where: { appointmentId: id } })
  const ask = (now = start) => askRecording(db, redis, fake.rooms, doula.id, id, now)
  const answer = (accepts: boolean, now = start) => answerRecording(db, redis, fake.rooms, mother.id, id, accepts, now)
  const rows = () => db.recording.findMany({ where: { roomId: room.id } }), sweep = (now: Date) => sweepRecordings(db, fake.rooms, now)
  const state = async (who: Caller = mum(mother.id)) => (await readRecording(db, redis, fake.rooms, who, id, start))?.state ?? null
  const leave = async (userId: string) => fake.people.get(room.name)!.delete((await db.roomMember.findFirstOrThrow({ where: { roomId: room.id, userId } })).identity)
  return { doula, mother, access, id, room, fake, ask, answer, rows, sweep, state, leave }
}
/** Accepté, puis arrêté et chiffré. */
async function recorded() {
  const it = await together()
  it.fake.state.sound = randomBytes(200_000)
  expect([await it.ask(), await it.answer(true)]).toEqual(['done', 'done'])
  expect(await stopRecording(db, it.fake.rooms, mum(it.mother.id), it.id, at(10))).toBe(true)
  await it.sweep(at(11))
  const [row] = await it.rows()
  return { ...it, row: row! }
}

describe('demander et répondre', () => {
  it('éteint : aucun bouton, et la demande est refusée ; allumé sans service : pareil', async () => {
    const { ask, state, doula, id } = await together()
    await allow(false)
    expect([await state(), await state(host(doula.id)), await ask()]).toEqual([null, null, 'off'])
    await allow(true)
    expect(await readRecording(db, redis, fakeRooms().rooms, host(doula.id), id, start)).toBeNull()
  })

  it('accord : daté, avec la version du texte, et rien ne commence avant', async () => {
    const { ask, answer, state, rows, mother, doula, fake } = await together()
    expect(await answer(true)).toBe('expired')
    expect(await ask()).toBe('done')
    expect([await state(), await rows(), fake.jobs.size]).toEqual(['asked', [], 0])
    expect(await answer(true, at(1))).toBe('done')
    expect(await rows()).toMatchObject([{ state: 'RUNNING', motherId: mother.id, doulaId: doula.id, consentedAt: at(1), textVersion: 'enregistrement-1', expiresAt: new Date(at(1).getTime() + 30 * DAY) }])
    expect([await state(), fake.jobs.size, await ask()]).toEqual(['running', 1, 'running'])
    // Deux fois le bouton : un seul enregistrement
    expect(await answer(true, at(1))).toBe('expired')
  })

  it('refus : rien dans la base, rien ne démarre, et on ne lui redemande pas', async () => {
    const { ask, answer, state, rows, room, fake, mother } = await together()
    await ask()
    expect(await answer(false)).toBe('done')
    expect([await state(), await ask(), await rows(), fake.jobs.size]).toEqual(['refused', 'refused', [], 0])
    expect(await db.roomEvent.count({ where: { roomId: room.id } })).toBe(0)
    expect(JSON.stringify(await buildExport(db, mother.id, []))).not.toMatch(/refus/)
    expect(await redis.ttl(`recording:no:${room.id}`)).toBeGreaterThan(0)
  })

  it('sans réponse en deux minutes, la demande disparaît', async () => {
    const { ask, room } = await together()
    await ask()
    const left = await redis.ttl(`recording:ask:${room.id}`)
    expect(left).toBeGreaterThan(110)
    expect(left).toBeLessThanOrEqual(120)
  })

  it('jamais un appel découverte, jamais un groupe, jamais une personne seule', async () => {
    const doula = await createCallDoula(), mother = await createUser(), fake = fakeRooms(folder)
    const call = await db.discoveryCall.create({ data: { doulaId: doula.id, userId: mother.id, firstName: 'Nina', email: mother.email, timezone: 'Europe/Paris', startsAt: start, endsAt: at(20) } })
    const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'GROUP', priceCents: 100 } })
    const cohort = await db.cohort.create({ data: { offerId: offer.id, doulaId: doula.id, name: 'Groupe', capacity: 8, startsAt: at(1440), endsAt: at(1530), sessions: { create: { position: 1, title: 'Séance', startsAt: at(1440), endsAt: at(1530) } } }, include: { sessions: true } })
    for (const [id, now] of [[call.id, start], [cohort.sessions[0]!.id, at(1440)]] as const) {
      await enterRoom(db, fake.rooms, host(doula.id), id, now)
      expect(await askRecording(db, redis, fake.rooms, doula.id, id, now)).toBe('unknown')
      expect(await readRecording(db, redis, fake.rooms, host(doula.id), id, now)).toBeNull()
    }
    const pair = await together()
    await pair.leave(pair.mother.id)
    expect(await pair.ask()).toBe('alone')
  })

  it('une autre mère, une autre doula, l\'administrateur : rien', async () => {
    const mine = await together(), other = await together(), admin = await createUser('ADMIN')
    await mine.ask()
    for (const userId of [other.mother.id, admin.id, mine.doula.id]) expect(await answerRecording(db, redis, mine.fake.rooms, userId, mine.id, true, start)).toBe('unknown')
    for (const userId of [other.doula.id, admin.id, mine.mother.id]) expect(await askRecording(db, redis, mine.fake.rooms, userId, mine.id, start)).toBe('unknown')
    expect(await mine.answer(true)).toBe('done')
    for (const who of [mum(other.mother.id), host(other.doula.id), host(admin.id), mum(admin.id)]) expect(await stopRecording(db, mine.fake.rooms, who, mine.id, start)).toBe(false)
    expect(await mine.state()).toBe('running')
  })

  it('le service ne démarre pas : aucune ligne, et elle peut réessayer', async () => {
    const { ask, answer, fake, rows, state } = await together()
    await ask()
    fake.state.failsToStart = true
    expect([await answer(true), await rows(), await state()]).toEqual(['down', [], 'idle'])
    fake.stop()
    await expect(ask()).rejects.toThrow()
  })
})

describe('arrêter', () => {
  it('l\'une ou l\'autre, à tout moment : le service s\'arrête aussitôt', async () => {
    for (const side of ['mother', 'doula'] as const) {
      const it = await together()
      await it.ask()
      await it.answer(true)
      expect(await stopRecording(db, it.fake.rooms, side === 'mother' ? mum(it.mother.id) : host(it.doula.id), it.id, at(3))).toBe(true)
      expect([[...it.fake.jobs.values()][0]!.state, await it.state()]).toEqual(['done', 'idle'])
    }
  })

  it('l\'une sort, l\'accès se ferme, le réglage s\'éteint, le rendez-vous est annulé : il s\'arrête seul', async () => {
    const causes = [
      ({ leave, mother }: Awaited<ReturnType<typeof together>>) => leave(mother.id), ({ leave, doula }: Awaited<ReturnType<typeof together>>) => leave(doula.id),
      ({ access }: Awaited<ReturnType<typeof together>>) => db.enrollment.update({ where: { id: access.id }, data: { status: 'SUSPENDED' } }), () => allow(false),
      ({ id }: Awaited<ReturnType<typeof together>>) => db.appointment.update({ where: { id }, data: { status: 'CANCELLED' } }),
    ]
    for (const cause of causes) {
      await allow(true)
      const it = await together()
      await it.ask()
      await it.answer(true)
      await it.sweep(at(1))
      expect((await it.rows())[0]!.state).toBe('RUNNING')
      await cause(it)
      await it.sweep(at(2))
      expect([...it.fake.jobs.values()][0]!.state, String(cause)).toBe('done')
      expect((await it.rows())[0]!.state).not.toBe('RUNNING')
    }
  })

  it('un travail que la base ne connaît pas est arrêté', async () => {
    const { fake, room, sweep } = await together()
    fake.jobs.set('inconnu', { room: room.name, id: randomUUID(), state: 'running' })
    fake.jobs.set('ailleurs', { room: 'une-salle-d-un-autre-site', id: randomUUID(), state: 'running' })
    await sweep(at(1))
    expect([fake.jobs.get('inconnu')!.state, fake.jobs.get('ailleurs')!.state]).toEqual(['done', 'running'])
  })
})

describe('garder, écouter, effacer', () => {
  it('chiffré, sans copie en clair ; la mère et sa doula l\'ouvrent, personne d\'autre', async () => {
    const { row, mother, doula, fake, access, id } = await recorded(), other = await together(), admin = await createUser('ADMIN')
    expect(row).toMatchObject({ state: 'READY', size: 200_000, endedAt: at(10) })
    expect(row.sealedKey).toMatch(/^v1\./)
    expect(await readdir(folder)).not.toContain(`${row.id}.mp3`)
    const sealed = await readFile(sealedFile(row.id))
    expect(sealed.includes(fake.state.sound.subarray(1000, 1032))).toBe(false)
    const read = async (who: ReturnType<typeof mum> | ReturnType<typeof host>) => {
      const file = await openRecording(db, who, row.id, at(20)), parts: Buffer[] = []
      if (!file) return null
      for await (const part of readSealed(file.path, file, 0, file.size - 1)) parts.push(part)
      return Buffer.concat(parts).equals(fake.state.sound)
    }
    expect([await read(mum(mother.id)), await read(host(doula.id))]).toEqual([true, true])
    for (const who of [mum(other.mother.id), host(other.doula.id), mum(admin.id), host(admin.id), mum(doula.id), host(mother.id)]) expect(await read(who)).toBeNull()
    expect((await listRecordings(db, host(doula.id), access.id, at(20))).map(({ id, minutes, startsAt }) => [id, minutes, startsAt])).toEqual([[row.id, 10, start]])
    expect((await readRecording(db, redis, fake.rooms, mum(mother.id), id, at(20)))!.isMade).toBe(true)
    // Confiée à une autre : ni l'ancienne, ni la nouvelle. La mère, toujours
    await db.enrollment.update({ where: { id: access.id }, data: { doulaId: other.doula.id } })
    expect([await read(host(doula.id)), await read(host(other.doula.id)), await read(mum(mother.id))]).toEqual([null, null, true])
  })

  it('la mère efface : plus de fichier, plus de clé, pour personne', async () => {
    const { row, mother, doula, fake, rows } = await recorded(), other = await together()
    expect(await removeRecording(db, fake.rooms, other.mother.id, row.id, at(20))).toBe(false)
    expect(await removeRecording(db, fake.rooms, doula.id, row.id, at(20))).toBe(false)
    expect(await removeRecording(db, fake.rooms, mother.id, row.id, at(20))).toBe(true)
    expect([await exists(sealedFile(row.id)), await rows()]).toEqual([false, []])
  })

  it('effacé pendant l\'appel : il s\'arrête, disparaît de l\'écran, et rien ne reste', async () => {
    const { ask, answer, rows, mother, fake, sweep } = await together()
    await ask()
    await answer(true)
    const [row] = await rows()
    expect(await removeRecording(db, fake.rooms, mother.id, row!.id, at(1))).toBe(true)
    expect(await listRecordings(db, mum(mother.id), undefined, at(1))).toEqual([])
    await sweep(at(2))
    expect([await rows(), await exists(sealedFile(row!.id)), (await readdir(folder)).includes(`${row!.id}.mp3`)]).toEqual([[], false, false])
  })

  it('trente jours : invisible à la seconde, effacé au passage suivant, même sans service vidéo', async () => {
    const { row, mother } = await recorded(), end = row.expiresAt
    expect(await openRecording(db, mum(mother.id), row.id, new Date(end.getTime() - 1))).not.toBeNull()
    expect(await openRecording(db, mum(mother.id), row.id, end)).toBeNull()
    await sweepRecordings(db, null, end)
    expect([await exists(sealedFile(row.id)), await db.recording.count({ where: { id: row.id } })]).toEqual([false, 0])
  })

  it('compte supprimé : fichier et ligne disparaissent ; l\'export les annonçait', async () => {
    const { row, mother, fake } = await recorded()
    expect((await buildExport(db, mother.id, [])).enregistrementsDeMesAppels).toMatchObject([{ rendezVous: start, versionDuTexte: 'enregistrement-1', fichier: `/api/recordings/file?id=${row.id}&download=1` }])
    site.rooms = fake.rooms
    await deleteAccount(db, redis, mother.id)
    site.rooms = null
    expect([await exists(sealedFile(row.id)), await db.recording.count({ where: { id: row.id } })]).toEqual([false, 0])
  })

  it('fichier jamais rendu : au bout de dix minutes, on le dit ; un vieux reste en clair est effacé', async () => {
    const { ask, answer, rows, mother, fake, sweep, id } = await together()
    await ask()
    await answer(true)
    await stopRecording(db, fake.rooms, mum(mother.id), id, at(5))
    const [row] = await rows(), old = join(folder, 'reste.mp3'), fresh = join(folder, 'neuf.mp3')
    await rm(join(folder, `${row!.id}.mp3`))
    await writeFile(old, 'son')
    await writeFile(fresh, 'son')
    await utimes(old, at(-600), at(-600))
    await utimes(fresh, at(4), at(4))
    await sweep(at(14))
    expect((await rows())[0]!.state).toBe('CLOSING')
    await sweep(at(16))
    expect([(await rows())[0]!.state, await exists(old), await exists(fresh)]).toEqual(['FAILED', false, true])
  })
})

describe('le fichier chiffré', () => {
  it('se lit au milieu ; changé, raccourci ou recopié ailleurs, il ne s\'ouvre pas', async () => {
    const plain = join(folder, 'essai'), sealed = join(folder, 'scelle'), bytes = randomBytes(150_000), key = randomBytes(32), id = randomUUID()
    await writeFile(plain, bytes)
    const place = { key, id, size: await sealFile(plain, sealed, { key, id }) }
    const read = async (from: number, to: number, where = place) => {
      const parts: Buffer[] = []
      for await (const part of readSealed(sealed, where, from, to)) parts.push(part)
      return Buffer.concat(parts)
    }
    for (const [from, to] of [[0, 149_999], [0, 0], [65_535, 65_536], [70_000, 140_000], [149_999, 149_999]] as const) expect((await read(from, to)).equals(bytes.subarray(from, to + 1)), `${from}-${to}`).toBe(true)
    await expect(read(0, 10, { ...place, id: randomUUID() })).rejects.toThrow()
    await expect(read(0, 10, { ...place, key: randomBytes(32) })).rejects.toThrow()
    await expect(read(0, 10, { ...place, size: 100_000 })).rejects.toThrow()
    const good = await readFile(sealed), bad = Buffer.from(good)
    bad[70_000]! ^= 1
    await writeFile(sealed, bad)
    expect((await read(0, 10)).length).toBe(11)
    await expect(read(66_000, 71_000)).rejects.toThrow()
    await writeFile(sealed, good)
    await truncate(sealed, good.length - 1000)
    await expect(read(140_000, 149_999)).rejects.toThrow()
  })
})
