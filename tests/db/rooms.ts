import { randomBytes } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sealNote } from '../../server/utils/message-crypto'
import { sealFile } from '../../server/utils/rooms/recording-file'
import { sealedFile } from '../../server/utils/rooms/recordings'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'
import { RoomsDown } from '../../server/utils/rooms/provider'
import type { RoomProvider, Seat } from '../../server/utils/rooms/provider'
import { db } from './factories'

/** L'accord « Mon carnet », sur le texte d'aujourd'hui. */
export const grantNotebook = (userId: string) => db.consent.create({ data: { userId, type: 'NOTEBOOK', textVersion: CONSENT_VERSIONS.NOTEBOOK, grantedAt: new Date() } })

/** Le service vidéo, en mémoire : ce que l'application lui demande, et rien d'autre. */
export function fakeRooms(folder = '') {
  const people = new Map<string, Set<string>>(), seats: Seat[] = [], calls: string[] = []
  const jobs = new Map<string, { room: string, id: string, state: 'running' | 'done' | 'failed' }>(), state = { failsToStart: false, sound: Buffer.from('son') }
  let isDown = false
  const ask = <T>(answer: T) => isDown ? Promise.reject(new RoomsDown()) : Promise.resolve(answer)
  const rooms: RoomProvider = {
    publicUrl: 'ws://test', isLocal: true,
    recorder: !folder
      ? null
      : {
          folder, getFileName: id => `${id}.mp3`, check: async () => !isDown,
          start: async (room, id) => {
            await ask(null)
            if (state.failsToStart) throw new RoomsDown()
            jobs.set(`travail-${id}`, { room, id, state: 'running' })
            return `travail-${id}`
          },
          stop: async (job) => {
            await ask(null)
            const work = jobs.get(job)
            if (work?.state === 'running') {
              work.state = 'done'
              await writeFile(join(folder, `${work.id}.mp3`), state.sound)
            }
          },
          read: async job => ask(jobs.get(job)?.state ?? 'failed'),
          list: async () => ask([...jobs].filter(([, { state }]) => state === 'running').map(([id, { room }]) => ({ id, room }))),
        },
    open: async (room) => {
      await ask(null)
      if (!people.has(room)) people.set(room, new Set())
    },
    makeToken: async (seat) => {
      people.get(seat.room)!.add(seat.identity)
      return `jeton-${seats.push(seat)}`
    },
    listPeople: async room => ask(people.has(room) ? [...people.get(room)!].map(identity => ({ identity, mic: { id: 'micro', isMuted: false } })) : null),
    remove: async (room, identity) => {
      await ask(null)
      people.get(room)?.delete(identity)
    },
    mute: async (_, { identity }) => void calls.push(await ask(`mute ${identity}`)),
    close: async room => void people.delete(await ask(room)),
    verifyEvent: async () => null, check: async () => void await ask(null),
  }
  const setDown = (value: boolean) => () => void (isDown = value)
  return { rooms, people, seats, calls, jobs, state, stop: setDown(true), start: setDown(false) }
}

/** Un enregistrement terminé, avec son vrai fichier chiffré. */
export async function createRecording({ id, roomId, motherId, doulaId }: { id: string, roomId: string, motherId: string, doulaId: string }, sound: string | Buffer, expiresAt = new Date(Date.now() + 30 * 86_400_000)) {
  const key = randomBytes(32), plain = join(tmpdir(), `${id}.mp3`), startedAt = new Date(Date.now() - 3_600_000)
  await writeFile(plain, sound)
  const size = await sealFile(plain, sealedFile(id), { key, id })
  await rm(plain)
  const { sealed, keyId } = sealNote({ key: key.toString('base64') }, { table: 'recording', id, userId: motherId })
  return db.recording.create({ data: { id, roomId, motherId, doulaId, state: 'READY', consentedAt: startedAt, startedAt, endedAt: new Date(), textVersion: 'enregistrement-1', sealedKey: sealed, keyId, size, expiresAt } })
}
