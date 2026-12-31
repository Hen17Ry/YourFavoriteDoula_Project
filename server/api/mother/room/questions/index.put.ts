import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readInput } from '../../../../utils/input'
import { usePrisma } from '../../../../utils/prisma'
import { roomNotFound } from '../../../../utils/rooms/enter'
import { changeQuestion } from '../../../../utils/rooms/questions'

const schema = z.strictObject({ id: z.uuid(), isShared: z.boolean().optional(), isDone: z.boolean().optional() })

/** Partager une de ses questions, la reprendre, ou la cocher. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id, ...change } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'roomByUser', userId)
    if (!await changeQuestion(usePrisma(), userId, id, change)) throw roomNotFound()
    return { ok: true }
  })
})
