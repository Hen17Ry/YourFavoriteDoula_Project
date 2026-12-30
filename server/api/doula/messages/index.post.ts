import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { messageSchema } from '../../../utils/message-input'
import { findClient, sendMessage } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), sendId: z.uuid(), text: messageSchema, /** Le rendez-vous dont ce message est le résumé. */ appointmentId: z.uuid().optional() })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, ...message } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'messageByUser', userId)
    const client = await findClient(usePrisma(), userId, id, new Date())
    const result = client && await sendMessage(usePrisma(), { motherId: client.motherId, doulaId: userId }, userId, message)
    if (result?.status !== 'done') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { message: result.message }
  })
})
