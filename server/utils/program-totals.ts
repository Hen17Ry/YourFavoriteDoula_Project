import type { PrismaClient } from '../../prisma/generated/client'
import { MODULE_SLUGS } from '../../shared/utils/program'

/** Sous ce nombre de mères, un total pourrait en désigner une : il n'est pas montré. */
export const MIN_GROUP = 5
/** Arrondi vers le bas, par cinq : comparer deux jours ne dit pas ce qu'une seule mère a fait. */
export const roundTotal = (count: number) => count < MIN_GROUP ? null : Math.floor(count / MIN_GROUP) * MIN_GROUP

/** Pour l'administrateur : combien de mères ont commencé et terminé chaque module. Le seul code d'administration qui lit cette table. */
export async function readTotals(db: PrismaClient) {
  const mothers = { user: { role: 'MOTHER' } } as const
  const count = async (where: object) => new Map((await db.moduleProgress.groupBy({ by: ['moduleId'], where: { ...mothers, ...where }, _count: true })).map(row => [row.moduleId, row._count]))
  const started = await count({ OR: [{ videoPositionAt: { not: null } }, { audioPositionAt: { not: null } }, { textPartAt: { not: null } }, { completedAt: { not: null } }] })
  const done = await count({ completedAt: { not: null } })
  const modules = await db.module.findMany({ where: { slug: { in: MODULE_SLUGS } }, orderBy: { position: 'asc' }, select: { id: true, slug: true } })
  return modules.map(({ id, slug }) => ({ slug, started: roundTotal(started.get(id) ?? 0), done: roundTotal(done.get(id) ?? 0) }))
}
