import { requireOwned, requireRole } from '../../../utils/auth'
import { readCohort } from '../../../utils/doulas'
import { listCohortOpenings } from '../../../utils/module-openings'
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
    const { startsAt, ...cohort } = row
    return { ...cohort, zone: timezone, modules: await listCohortOpenings(usePrisma(), { startsAt, sessions: row.sessions }, timezone) }
  })
})
