import { requireOwned, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { readSharedNotebook } from '../../../utils/notebook'
import { usePrisma } from '../../../utils/prisma'

/** Ce que cette cliente partage en ce moment. Relu à chaque demande : un partage arrêté disparaît aussitôt. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'DOULA')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, doulaId => readSharedNotebook(usePrisma(), doulaId, id))
})
