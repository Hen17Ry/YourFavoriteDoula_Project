import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { noteSchema } from '../../../utils/contents/clean'
import { returnProfile } from '../../../utils/contents/review'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), note: noteSchema })

/** Demande une correction à une doula, sur son profil. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id, note } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await returnProfile(usePrisma(), userId, id, note)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    wakeWorker(event)
    return { ok: true }
  })
})
