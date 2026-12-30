import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { searchAll } from '../../utils/people'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ text: z.string().trim().min(2).max(100) })

/** En POST : un prénom ou une adresse n'entre jamais dans une adresse de page, ni dans un journal. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { text } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'searchByUser', userId)
    return searchAll(usePrisma(), text)
  })
})
