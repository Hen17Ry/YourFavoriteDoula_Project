import { Readable } from 'node:stream'
import { setResponseHeaders } from 'h3'
import { z } from 'zod'
import { requireOwned, requireRole } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { sendFile } from '../../utils/media/send'
import { usePrisma } from '../../utils/prisma'
import { readSealed } from '../../utils/rooms/recording-file'
import { openRecording } from '../../utils/rooms/recordings'

const schema = z.strictObject({ id: z.uuid(), download: z.literal('1').optional() })

/** Le son d'un rendez-vous, déchiffré au passage. Seulement la mère, et la doula qui l'accompagne encore. Jamais l'administrateur. */
export default defineEventHandler(async (event) => {
  const role = (await requireRole(event, 'MOTHER', 'DOULA')).role === 'DOULA' ? 'DOULA' : 'MOTHER'
  const { id, download } = readQuery(event, schema)
  const file = await requireOwned(event, userId => openRecording(usePrisma(), { userId, role }, id))
  setResponseHeaders(event, { 'Cache-Control': 'no-store' })
  return sendFile(event, { ...file, type: 'audio/mpeg', read: (start, end) => Readable.from(readSealed(file.path, file, start, end)) }, download && 'rendez-vous.mp3')
})
