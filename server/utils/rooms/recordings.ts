import { randomBytes } from 'node:crypto'
import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient, Recording } from '../../../prisma/generated/client'
import { ASK_SECONDS, RECORDING_VERSION } from '../../../shared/utils/rooms'
import { currentEnrollment } from '../doulas'
import { getFilesFolder } from '../files/folder'
import { checkMessageKeys, openNote, sealNote } from '../message-crypto'
import { logSecurity } from '../security-log'
import { readSettings } from '../settings'
import { RoomsDown } from './provider'
import type { Recorder, RoomProvider } from './provider'
import { sealFile } from './recording-file'
import { findMeeting, isOpenNow, readRoom } from './seats'
import type { Caller, Meeting } from './seats'

/**
 * Enregistrer le son d'une séance individuelle. Éteint tant que l'administrateur ne l'a pas allumé. La doula demande, la mère accepte ou
 * refuse, chacune arrête quand elle veut. La demande et le refus vivent dans Redis et disparaissent seuls : un refus n'est écrit nulle part ailleurs.
 */
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
/** Après un refus, on ne redemande pas pendant cet appel. */
const REFUSAL_SECONDS = 6 * 3600
/** Le service n'a pas rendu le fichier à temps : l'enregistrement est perdu, et on le dit. */
const GIVE_UP = 10 * MINUTE
/** Aucun appel ne dure autant : un fichier en clair plus vieux est un reste. */
const LEFTOVER = 6 * HOUR
const askKey = (roomId: string) => `recording:ask:${roomId}`, refusalKey = (roomId: string) => `recording:no:${roomId}`
const UNFINISHED = { state: { in: ['RUNNING', 'CLOSING'] } } satisfies Prisma.RecordingWhereInput

/** Numéros au hasard : le nom d'un fichier ne dit ni qui, ni quand. */
const plainFile = (recorder: Recorder, id: string) => join(recorder.folder, recorder.getFileName(id))
export const sealedFile = (id: string) => join(getFilesFolder(), 'enregistrements', id)
const isEnabled = async (db: PrismaClient) => Boolean((await readSettings(db)).recordingEnabledAt)

/** Le service d'enregistrement peut-il servir maintenant ? Sinon, le réglage refuse de s'allumer. */
export const isRecorderReady = async (rooms: RoomProvider | null) => rooms?.recorder ? rooms.recorder.check().catch(() => false) : false

async function findSpot(db: PrismaClient, who: Caller, id: string, now: Date) {
  const meeting = await findMeeting(db, who, id, now)
  // Jamais un appel découverte, jamais un groupe
  if (meeting?.kind !== 'appointment') return null
  const room = await readRoom(db, meeting)
  return room ? { meeting, room } : null
}
/** Toutes les deux dans la salle : on n'enregistre jamais une personne seule. */
async function areBothThere(db: PrismaClient, rooms: RoomProvider, room: { id: string, name: string }, meeting: Meeting): Promise<boolean> {
  const members = await db.roomMember.findMany({ where: { roomId: room.id, userId: { in: [meeting.doula.id, ...meeting.mothers.map(({ id }) => id)] }, excludedAt: null }, select: { identity: true } })
  const there = new Set((await rooms.listPeople(room.name))?.map(({ identity }) => identity))
  return members.length === 2 && members.every(({ identity }) => there.has(identity))
}

/** Ce que l'écran d'appel en sait. Null : rien à montrer, aucun bouton. Un enregistrement en cours se voit toujours. */
export async function readRecording(db: PrismaClient, redis: Redis, rooms: RoomProvider | null, who: Caller, id: string, now = new Date()) {
  const meeting = await findMeeting(db, who, id, now)
  if (meeting?.kind !== 'appointment') return null
  const room = await readRoom(db, meeting), settings = await readSettings(db)
  const isRunning = room !== null && await db.recording.count({ where: { roomId: room.id, state: 'RUNNING' } }) > 0
  if (!isRunning && (!settings.recordingEnabledAt || !rooms?.recorder)) return null
  const [asked, refused] = room ? await redis.mget(askKey(room.id), refusalKey(room.id)) : [null, null]
  const made = room !== null && await db.recording.count({ where: { roomId: room.id, state: { not: 'RUNNING' }, expiresAt: { gt: now } } }) > 0
  return { state: isRunning ? 'running' as const : asked ? 'asked' as const : refused ? 'refused' as const : 'idle' as const, days: settings.recordingDays, isMade: made }
}

export type AskResult = 'done' | 'unknown' | 'off' | 'alone' | 'refused' | 'running' | 'down'
/** La doula demande. Rien n'est enregistré : la mère a deux minutes pour répondre. */
export async function askRecording(db: PrismaClient, redis: Redis, rooms: RoomProvider, doulaId: string, id: string, now = new Date()): Promise<AskResult> {
  const spot = await findSpot(db, { userId: doulaId, role: 'DOULA' }, id, now)
  if (!spot || !isOpenNow(spot.meeting, now)) return 'unknown'
  const { meeting, room } = spot
  if (!await isEnabled(db)) return 'off'
  if (await db.recording.count({ where: { roomId: room.id, ...UNFINISHED } })) return 'running'
  if (await redis.exists(refusalKey(room.id))) return 'refused'
  if (!await areBothThere(db, rooms, room, meeting)) return 'alone'
  if (!await isRecorderReady(rooms)) return 'down'
  await redis.set(askKey(room.id), '1', 'EX', ASK_SECONDS)
  return 'done'
}

export type AnswerResult = 'done' | 'unknown' | 'expired' | 'off' | 'alone' | 'down'
/** La mère répond. Son accord porte sa date et la version du texte lu, et vaut pour cet appel seulement. */
export async function answerRecording(db: PrismaClient, redis: Redis, rooms: RoomProvider, motherId: string, id: string, accepts: boolean, now = new Date()): Promise<AnswerResult> {
  const spot = await findSpot(db, { userId: motherId, role: 'MOTHER' }, id, now)
  if (!spot || !isOpenNow(spot.meeting, now)) return 'unknown'
  const { meeting, room } = spot
  // Une demande ne sert qu'une fois, même si elle touche deux fois le bouton
  if (await redis.getdel(askKey(room.id)) === null) return 'expired'
  if (!accepts) {
    await redis.set(refusalKey(room.id), '1', 'EX', REFUSAL_SECONDS)
    return 'done'
  }
  const { recordingEnabledAt, recordingDays } = await readSettings(db)
  if (!recordingEnabledAt || !rooms.recorder) return 'off'
  if (!await areBothThere(db, rooms, room, meeting)) return 'alone'
  // Écrit avant de commencer : jamais un son sans accord daté
  const row = await db.recording.create({ data: { roomId: room.id, motherId, doulaId: meeting.doula.id, consentedAt: now, startedAt: now, textVersion: RECORDING_VERSION, expiresAt: new Date(now.getTime() + recordingDays * DAY) } })
  try {
    const jobId = await rooms.recorder.start(room.name, row.id)
    const { count } = await db.recording.updateMany({ where: { id: row.id, state: 'RUNNING' }, data: { jobId } })
    // Arrêté pendant le démarrage : on arrête aussi le service
    if (!count) {
      await db.recording.updateMany({ where: { id: row.id }, data: { jobId } })
      await rooms.recorder.stop(jobId)
    }
    logSecurity('recording_started', { userId: motherId })
    return 'done'
  }
  catch (error) {
    if (!(error instanceof RoomsDown)) throw error
    await db.recording.deleteMany({ where: { id: row.id, jobId: null } })
    return 'down'
  }
}

/** L'une ou l'autre arrête, à tout moment. Service en panne : le worker réessaie, et l'écran dit déjà que c'est arrêté. */
export async function stopRecording(db: PrismaClient, rooms: RoomProvider, who: Caller, id: string, now = new Date()): Promise<boolean> {
  const spot = await findSpot(db, who, id, now)
  if (!spot) return false
  const running = await db.recording.findFirst({ where: { roomId: spot.room.id, state: 'RUNNING' } })
  if (running) await close(db, rooms.recorder, running, now)
  return true
}
async function close(db: PrismaClient, recorder: Recorder | null, { id, jobId }: Recording, now: Date) {
  await db.recording.updateMany({ where: { id, state: 'RUNNING' }, data: { state: 'CLOSING', endedAt: now } })
  if (jobId) await recorder?.stop(jobId)
}

// --- Après l'appel

const SHOWN = { id: true, state: true, startedAt: true, endedAt: true, expiresAt: true, size: true, room: { select: { appointment: { select: { startsAt: true } } } } } satisfies Prisma.RecordingSelect
type Shown = Prisma.RecordingGetPayload<{ select: typeof SHOWN }>
const show = ({ id, state, startedAt, endedAt, expiresAt, room }: Shown) => ({ id, state: state === 'RUNNING' ? 'CLOSING' as const : state, startsAt: room.appointment?.startsAt ?? startedAt, minutes: endedAt ? Math.max(1, Math.round((endedAt.getTime() - startedAt.getTime()) / MINUTE)) : null, expiresAt })
/** Les siens pour la mère. Pour la doula : les siens aussi, et seulement tant qu'elle accompagne cette mère. */
const visible = ({ userId, role }: Caller, now: Date): Prisma.RecordingWhereInput => ({
  expiresAt: { gt: now },
  ...role === 'MOTHER' ? { motherId: userId } : { doulaId: userId, room: { appointment: { enrollment: { doulaId: userId, ...currentEnrollment(now) } } } },
})
export async function listRecordings(db: PrismaClient, who: Caller, enrollmentId?: string, now = new Date()) {
  const rows = await db.recording.findMany({ where: { AND: [visible(who, now), enrollmentId ? { room: { appointment: { enrollmentId } } } : {}] }, orderBy: { startedAt: 'desc' }, select: SHOWN })
  return rows.map(show)
}
/** De quoi lire un fichier. Null : pas le sien, pas prêt, expiré ou effacé. */
export async function openRecording(db: PrismaClient, who: Caller, id: string, now = new Date()) {
  const row = await db.recording.findFirst({ where: { AND: [{ id, state: 'READY' }, visible(who, now)] } })
  if (!row?.sealedKey || !row.keyId || !row.size) return null
  const { key } = openNote<{ key: string }>({ table: 'recording', id, userId: row.motherId, sealed: row.sealedKey, keyId: row.keyId })
  return { path: sealedFile(id), id, size: row.size, key: Buffer.from(key, 'base64') }
}

/** La mère efface, tout de suite et pour toutes les deux. Pas encore fini : le worker efface dès que le service a rendu le fichier. */
export async function removeRecording(db: PrismaClient, rooms: RoomProvider | null, motherId: string, id: string, now = new Date()): Promise<boolean> {
  const row = await db.recording.findFirst({ where: { id, motherId, expiresAt: { gt: now } } })
  if (!row) return false
  await db.recording.updateMany({ where: { id }, data: { expiresAt: now } })
  if (row.state === 'RUNNING') await close(db, rooms?.recorder ?? null, row, now).catch(() => {})
  await eraseExpired(db, rooms?.recorder ?? null, now, id)
  logSecurity('recording_removed', { userId: motherId })
  return true
}
/** Les fichiers d'une mère qui supprime son compte. Leurs clés partent avec les lignes de la base. */
export async function eraseRecordingFiles(rooms: RoomProvider | null, ids: string[]): Promise<void> {
  for (const id of ids) await Promise.all([rm(sealedFile(id), { force: true }), rooms?.recorder ? rm(plainFile(rooms.recorder, id), { force: true }) : null])
}
/** Durée passée, ou effacé par la mère. Le fichier d'abord : une ligne sans fichier se rattrape, un fichier sans ligne s'oublie. */
async function eraseExpired(db: PrismaClient, recorder: Recorder | null, now: Date, id?: string) {
  for (const row of await db.recording.findMany({ where: { id, expiresAt: { lte: now }, state: { in: ['READY', 'FAILED'] } }, select: { id: true } })) {
    await rm(sealedFile(row.id), { force: true })
    if (recorder) await rm(plainFile(recorder, row.id), { force: true })
    await db.recording.deleteMany({ where: { id: row.id } })
  }
}

/** Chiffre le fichier rendu par le service, puis efface l'original. */
async function finish(db: PrismaClient, recorder: Recorder, { id, motherId }: Recording) {
  await checkMessageKeys(db)
  const key = randomBytes(32), source = plainFile(recorder, id)
  const size = await sealFile(source, sealedFile(id), { key, id })
  const { sealed, keyId } = sealNote({ key: key.toString('base64') }, { table: 'recording', id, userId: motherId })
  const { count } = await db.recording.updateMany({ where: { id, state: 'CLOSING' }, data: { state: 'READY', sealedKey: sealed, keyId, size } })
  await rm(source, { force: true })
  // Compte supprimé pendant ce temps : il ne reste rien
  if (!count) await rm(sealedFile(id), { force: true })
}

/** Un enregistrement qui échoue n'empêche pas de suivre les autres. */
async function safely(work: () => Promise<void>) {
  try {
    await work()
  }
  catch (error) {
    logSecurity('recording_failed', { reason: error instanceof RoomsDown ? 'down' : 'error' })
  }
}

/**
 * Le suivi, plusieurs fois par minute : arrête ce qui n'a plus lieu d'être (une des deux est sortie, réglage éteint, rendez-vous fini ou
 * annulé), chiffre ce qui est terminé, efface ce qui a expiré. Un travail inconnu de la base est arrêté.
 */
export async function sweepRecordings(db: PrismaClient, rooms: RoomProvider | null, now = new Date()): Promise<void> {
  const recorder = rooms?.recorder ?? null
  await safely(async () => {
    const isOn = await isEnabled(db)
    for (const row of await db.recording.findMany({ where: { state: 'RUNNING' }, include: { room: true } })) {
      const id = row.room.appointmentId
      const meeting = id ? await findMeeting(db, { userId: row.motherId, role: 'MOTHER' }, id, now) : null
      const isFine = recorder && isOn && !row.room.endedAt && meeting?.doula.id === row.doulaId && isOpenNow(meeting, now) && await areBothThere(db, rooms!, row.room, meeting)
      // Quelques secondes pour démarrer. Ensuite, sans numéro de travail, il n'y a rien à garder
      const isStuck = !row.jobId && now.getTime() - row.startedAt.getTime() > MINUTE
      if (!isFine || isStuck || (row.jobId && await recorder!.read(row.jobId) !== 'running')) await close(db, recorder, row, now)
    }
    for (const row of await db.recording.findMany({ where: { state: 'CLOSING' } })) await safely(async () => {
      const state = recorder && row.jobId ? await recorder.read(row.jobId) : 'failed'
      if (state === 'running') await recorder!.stop(row.jobId!)
      const isLate = now.getTime() - row.endedAt!.getTime() > GIVE_UP
      const isThere = recorder !== null && state === 'done' && await stat(plainFile(recorder, row.id)).then(({ size }) => size > 0, () => false)
      if (isThere) await finish(db, recorder, row)
      else if (state === 'failed' || isLate) {
        await db.recording.updateMany({ where: { id: row.id, state: 'CLOSING' }, data: { state: 'FAILED' } })
        if (recorder) await rm(plainFile(recorder, row.id), { force: true })
        logSecurity('recording_failed', { reason: isLate ? 'late' : 'service' })
      }
    })
    if (recorder) {
      const known = new Set((await db.recording.findMany({ where: UNFINISHED, select: { jobId: true, startedAt: true } })).map(({ jobId }) => jobId))
      for (const { id, room } of await recorder.list()) {
        // Un travail qui démarre n'a pas encore son numéro dans la base. Une salle d'un autre site n'est pas la nôtre
        const own = known.has(id) ? null : await db.room.findUnique({ where: { name: room }, select: { recordings: { where: { ...UNFINISHED, jobId: null }, select: { id: true } } } })
        if (own && !own.recordings.length) await recorder.stop(id)
      }
      for (const name of await readdir(recorder.folder).catch(() => [])) {
        const path = join(recorder.folder, name), age = await stat(path).then(file => file.isFile() ? now.getTime() - file.mtimeMs : 0, () => 0)
        if (age > LEFTOVER) await rm(path, { force: true })
      }
    }
  })
  // Même si le service est en panne ou retiré : une durée passée efface
  await safely(() => eraseExpired(db, recorder, now))
}
