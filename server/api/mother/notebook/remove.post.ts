import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { removeItem } from '../../../utils/notebook'
import { subjectSchema } from '../../../utils/notebook-input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ kind: subjectSchema, id: z.uuid() })

/** Supprime un plan ou un rendez-vous, après confirmation à l'écran. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { kind, id } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    if (!await removeItem(usePrisma(), userId, kind, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
