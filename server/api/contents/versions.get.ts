import { createError } from 'h3'
import { orUnavailable, requireRole } from '../../utils/auth'
import { listVersions } from '../../utils/contents/drafts'
import { idSchema, readQuery } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(async () => {
    const versions = await listVersions(usePrisma(), actor, id)
    if (!versions) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return versions
  })
})
