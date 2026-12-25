import { createError } from 'h3'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { isUpcoming, listCallCandidates } from '../../../utils/calls'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** Les doulas qui peuvent reprendre cet appel, à la même heure. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(async () => {
    const call = await usePrisma().discoveryCall.findUnique({ where: { id } })
    if (!call || !isUpcoming(call)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { options: await listCallCandidates(usePrisma(), call) }
  })
})
