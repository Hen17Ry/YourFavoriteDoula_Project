import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { personSchema } from '../../utils/contents/clean'
import { forgetLibrary } from '../../utils/contents/published'
import { saveReviewer } from '../../utils/contents/review'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ publicName: personSchema, title: personSchema, showsName: z.boolean() })

/** Son nom, sa qualité, et son accord pour les montrer sur le site. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'REVIEWER')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await saveReviewer(usePrisma(), userId, input)
    forgetLibrary()
    return { ok: true }
  })
})
