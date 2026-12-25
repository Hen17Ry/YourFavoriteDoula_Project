import { createError } from 'h3'
import { readZone } from '../../../utils/admin'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { readDeparture } from '../../../utils/departure'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** Ce qu'une doula laisse si on arrête son accès, et qui peut le reprendre. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = readQuery(event, idSchema)
  const row = await orUnavailable(() => readDeparture(usePrisma(), id))
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return { ...row, timezone: await readZone(usePrisma(), userId) }
})
