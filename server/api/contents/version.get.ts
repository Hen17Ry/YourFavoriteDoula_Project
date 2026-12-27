import { createError } from 'h3'
import { z } from 'zod'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readVersion } from '../../utils/contents/drafts'
import { readQuery } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), version: z.uuid() })

export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id, version } = readQuery(event, schema)
  return orUnavailable(async () => {
    const found = await readVersion(usePrisma(), actor, id, version)
    if (!found) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return found
  })
})
