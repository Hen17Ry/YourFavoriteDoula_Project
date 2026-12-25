import { createError } from 'h3'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { listDoulas } from '../../../utils/doulas'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  const { id } = readQuery(event, idSchema)
  const row = await orUnavailable(() => listDoulas(usePrisma(), new Date(), id).then(([doula]) => doula))
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return row
})
