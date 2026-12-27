import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { eraseNotebook } from '../../../utils/notebook'
import { logSecurity } from '../../../utils/security-log'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ erase: z.literal(true) })

/** Retire son accord : tout le carnet est effacé, partages compris. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await eraseNotebook(usePrisma(), userId)
    logSecurity('notebook_erased', { userId })
    return { ok: true }
  })
})
