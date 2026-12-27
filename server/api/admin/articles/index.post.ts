import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { createArticle } from '../../../utils/contents/drafts'
import { readInput } from '../../../utils/input'
import { cleanText } from '../../../utils/module-text'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ title: z.string().max(90).transform(text => cleanText(text).replace(/\s+/g, ' ').trim()).pipe(z.string().min(3)) })

export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN')
  const { title } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', actor.userId)
    return { id: await createArticle(usePrisma(), actor, title) }
  })
})
