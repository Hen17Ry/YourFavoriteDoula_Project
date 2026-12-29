import { enforceLimit, orUnavailable, requireOwned, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { readSheet } from '../../../utils/notebook'
import { usePrisma } from '../../../utils/prisma'

/** Ce qui s'imprime. Le PDF est fait par le navigateur : rien n'est gardé ici. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER')
  const { id } = readQuery(event, idSchema)
  await orUnavailable(() => enforceLimit(event, 'notebookReadsByUser', auth.userId))
  return requireOwned(event, userId => readSheet(usePrisma(), userId, id))
})
