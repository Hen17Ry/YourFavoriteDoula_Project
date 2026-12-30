import { orUnavailable, requireUser } from '../utils/auth'
import { usePrisma } from '../utils/prisma'
import { readSpace } from '../utils/space'

/** Le menu de chaque espace : son propre prénom, et combien de choses attendent. */
export default defineEventHandler(async (event) => {
  const auth = await requireUser(event)
  return orUnavailable(() => readSpace(usePrisma(), auth))
})
