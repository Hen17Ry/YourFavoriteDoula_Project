import { readMotherAgenda } from '../../../utils/agenda'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'

/** Ses séances et ses rendez-vous. Le lien visio n'y est que de quinze minutes avant jusqu'à la fin. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(() => readMotherAgenda(usePrisma(), userId))
})
