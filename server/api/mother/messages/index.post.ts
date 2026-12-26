import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { messageSchema } from '../../../utils/message-input'
import { sendMessage } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ doulaId: z.uuid(), sendId: z.uuid(), text: messageSchema })

/** `doulaId` : la doula affichée. Si elle a changé entre-temps, rien ne part vers une personne inattendue. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { doulaId, ...message } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'messageByUser', userId)
    const result = await sendMessage(usePrisma(), { motherId: userId, doulaId }, userId, message)
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    return { message: result.message }
  })
})
