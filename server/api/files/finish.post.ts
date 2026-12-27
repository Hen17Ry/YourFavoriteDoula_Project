import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { finishUpload } from '../../utils/files/uploads'
import { idSchema, readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

/** Vérifie le vrai contenu du fichier reçu. Refusé : il est effacé. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'filesByUser', actor.userId)
    const result = await finishUpload(usePrisma(), actor, id)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'ready') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return result.file
  })
})
