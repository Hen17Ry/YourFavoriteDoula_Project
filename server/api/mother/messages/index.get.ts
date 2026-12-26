import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readQuery } from '../../../utils/input'
import { readMotherThread } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ doula: z.uuid().optional(), before: z.uuid().optional() })

/** Sa conversation. `doula` : un ancien échange, en lecture seule. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { doula, before } = readQuery(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'threadByUser', userId)
    const thread = await readMotherThread(usePrisma(), userId, { withDoula: doula, before })
    if (!thread) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return thread
  })
})
