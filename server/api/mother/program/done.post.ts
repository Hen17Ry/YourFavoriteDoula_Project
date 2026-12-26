import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { markModule } from '../../../utils/program'
import { requireModule, slugSchema } from '../../../utils/program-input'

const schema = z.strictObject({ slug: slugSchema, done: z.boolean() })

/** Marquer un module comme terminé, ou le rouvrir. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER')
  const { slug, done } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', auth.userId)
    const { id } = await requireModule(event, auth, slug)
    await markModule(usePrisma(), auth.userId, id, done)
    return { ok: true }
  })
})
