import { requireRole } from '../../../utils/auth'
import { idSchema, readInput } from '../../../utils/input'
import { answerEntry } from '../../../utils/rooms/enter'

/** La doula ouvre sa salle et y entre. Les mères qui attendent entrent ensuite. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id } = await readInput(event, idSchema)
  return answerEntry(event, { userId, role: 'DOULA' }, id)
})
