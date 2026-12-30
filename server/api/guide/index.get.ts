import { orUnavailable, requireRole } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { readGuide } from '../../utils/space'

/** « Pour commencer » : ce qui est déjà fait, lu dans ses propres données. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER', 'DOULA', 'ADMIN')
  return orUnavailable(async () => ({ steps: await readGuide(usePrisma(), auth) }))
})
