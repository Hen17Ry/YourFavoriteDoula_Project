import { requireRole } from '../../../utils/auth'
import { idSchema, readInput } from '../../../utils/input'
import { answerEntry } from '../../../utils/rooms/enter'

/** Entrer dans la salle. Tant que sa doula n'y est pas, la réponse est « attendre », sans rien qui permette d'entrer. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id } = await readInput(event, idSchema)
  return answerEntry(event, { userId, role: 'MOTHER' }, id)
})
