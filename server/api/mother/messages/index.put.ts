import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { messageSchema } from '../../../utils/message-input'
import { editMessage } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), text: messageSchema })

/** Corriger son message, pendant quinze minutes, s'il n'a pas été lu. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id, text } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'messageByUser', userId)
    const result = await editMessage(usePrisma(), userId, id, text)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result === 'late') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'late' } })
    return { ok: true }
  })
})
