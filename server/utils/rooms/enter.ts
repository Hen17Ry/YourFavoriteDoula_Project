import { createError } from 'h3'
import type { H3Event } from 'h3'
import { enforceLimit, orUnavailable } from '../auth'
import { usePrisma } from '../prisma'
import { logSecurity } from '../security-log'
import { hasRooms, useRooms } from './index'
import { RoomsDown } from './provider'
import type { RoomProvider } from './provider'
import type { AnswerResult, AskResult } from './recordings'
import { enterRoom } from './rooms'
import type { Caller } from './seats'

export const roomNotFound = () => createError({ statusCode: 404, statusMessage: 'Not Found' })
const refuse = (statusCode: number, code: string) => createError({ statusCode, statusMessage: statusCode === 503 ? 'Service Unavailable' : 'Conflict', data: { code } })

/** Une panne du service vidéo ne touche que l'appel : la page le dit, le reste du site continue. */
export function withRooms<T>(work: (rooms: RoomProvider) => Promise<T>): Promise<T> {
  return orUnavailable(async () => {
    if (!hasRooms()) throw refuse(503, 'rooms-down')
    try {
      return await work(useRooms())
    }
    catch (error) {
      if (!(error instanceof RoomsDown)) throw error
      logSecurity('room_failed', { reason: 'down' })
      throw refuse(503, 'rooms-down')
    }
  })
}

/** Entrer, pour la mère comme pour la doula. Le jeton n'est écrit dans aucun journal. */
export function answerEntry(event: H3Event, who: Caller, id: string) {
  return withRooms(async (rooms) => {
    await enforceLimit(event, 'roomByUser', who.userId)
    const entry = await enterRoom(usePrisma(), rooms, who, id)
    if (entry.status === 'unknown') throw roomNotFound()
    if (entry.status === 'closed') throw refuse(409, 'room-closed')
    if (entry.status === 'excluded') throw refuse(409, 'room-excluded')
    if (entry.status !== 'ready') return { status: 'waiting' as const }
    logSecurity('room_opened', { userId: who.userId })
    return { status: 'ready' as const, token: entry.token, url: rooms.publicUrl, isLocal: rooms.isLocal }
  })
}

/** Demande ou réponse d'enregistrement : la raison d'un échec, sans détail sur le service. */
export function reportRecording(result: AskResult | AnswerResult) {
  if (result === 'unknown') throw roomNotFound()
  if (result !== 'done') throw refuse(409, `recording-${result}`)
  return { ok: true }
}
