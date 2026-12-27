import { createError } from 'h3'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readUpload } from '../../utils/files/uploads'
import { idSchema, readQuery } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

/** Où reprendre un envoi coupé. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(async () => {
    const state = await readUpload(usePrisma(), actor, id)
    if (!state) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return state
  })
})
