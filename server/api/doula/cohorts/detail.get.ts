import { requireOwned, requireRole } from '../../../utils/auth'
import { readCohort } from '../../../utils/doulas'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** Un groupe. Celui d'une autre doula répond comme un groupe qui n'existe pas. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'DOULA')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, async (doulaId) => {
    const row = await readCohort(usePrisma(), doulaId, id)
    if (!row) return null
    const { timezone } = await usePrisma().user.findUniqueOrThrow({ where: { id: doulaId }, select: { timezone: true } })
    return { ...row, zone: timezone }
  })
})
