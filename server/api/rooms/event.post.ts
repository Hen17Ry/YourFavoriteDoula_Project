import { createError, getHeader, readRawBody } from 'h3'
import { enforceLimit, getIpMark, orUnavailable } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { hasRooms, useRooms } from '../../utils/rooms'
import { applyRoomEvent } from '../../utils/rooms/rooms'
import { logSecurity } from '../../utils/security-log'

/**
 * Annonce du service vidéo : arrivée, départ, incident. Sans cookie ni origine : sa signature la protège, texte compris. Répétée,
 * elle ne compte qu'une fois. Une salle inconnue reçoit la même réponse.
 */
export default defineEventHandler(async (event) => {
  if (!hasRooms()) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  const fact = await useRooms().verifyEvent(await readRawBody(event) ?? '', getHeader(event, 'authorization'))
  if (!fact) {
    await orUnavailable(() => enforceLimit(event, 'badNotificationByIp'))
    logSecurity('room_event_refused', { ip: getIpMark(event) })
    throw createError({ statusCode: 400, statusMessage: 'Bad Request' })
  }
  return orUnavailable(async () => {
    await applyRoomEvent(usePrisma(), fact)
    return { ok: true }
  })
})
