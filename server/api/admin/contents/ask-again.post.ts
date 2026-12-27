import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { askAgain } from '../../../utils/contents/review'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** Demande une nouvelle relecture d'un texte déjà en ligne, sans le changer : après un an, par exemple. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await askAgain(usePrisma(), id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    wakeWorker(event)
    return { ok: true }
  })
})
