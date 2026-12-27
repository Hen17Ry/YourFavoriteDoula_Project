import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { shareItem } from '../../../utils/notebook'
import { subjectSchema } from '../../../utils/notebook-input'
import { logSecurity } from '../../../utils/security-log'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ kind: subjectSchema, id: z.uuid(), doulaId: z.uuid(), on: z.boolean() })

/** Partage un élément avec sa doula actuelle, ou l'arrête. Le journal garde la date, jamais de quoi il s'agit. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    const result = await shareItem(usePrisma(), userId, input)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result === 'changed') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    if (result === 'done') logSecurity(input.on ? 'notebook_shared' : 'notebook_unshared', { userId })
    return { ok: true }
  })
})
