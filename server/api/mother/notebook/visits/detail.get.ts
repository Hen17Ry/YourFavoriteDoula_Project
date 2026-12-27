import { requireOwned, requireRole } from '../../../../utils/auth'
import { idSchema, readQuery } from '../../../../utils/input'
import { usePrisma } from '../../../../utils/prisma'
import { readVisit } from '../../../../utils/visits'

/** Un rendez-vous médical. Celui d'une autre répond comme s'il n'existait pas. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'MOTHER')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, userId => readVisit(usePrisma(), userId, id))
})
