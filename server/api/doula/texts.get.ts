import { orUnavailable, requireRole } from '../../utils/auth'
import { readTeamTexts } from '../../utils/contents/published'
import { usePrisma } from '../../utils/prisma'

/** La marche à suivre quand une doula est inquiète, et l'aide pour une cliente en pause. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    const texts = await readTeamTexts(usePrisma())
    return { helpProcedure: texts?.helpProcedure ?? [], pauseHelp: texts?.pauseHelp ?? '' }
  })
})
