import { createError } from 'h3'
import { z } from 'zod'
import { callNoteSchema, followUpSchema, LEADS } from '../../../../shared/utils/calls'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { markUnsuitable } from '../../../utils/calls'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.union([
  z.strictObject({ id: z.uuid(), on: z.literal(false) }),
  z.strictObject({ id: z.uuid(), on: z.literal(true), reason: callNoteSchema, message: followUpSchema, lead: z.enum(LEADS).nullable() }),
])

/** Après un appel fait : ce n'est pas adapté. La note est facultative et reste chez la doula ; la mère reçoit seulement son mot. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await markUnsuitable(usePrisma(), userId, input.id, input.on ? input : null)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
