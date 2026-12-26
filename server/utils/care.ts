import { Prisma } from '../../prisma/generated/client'
import type { PrismaClient } from '../../prisma/generated/client'
import { currentEnrollment } from './doulas'

type Db = PrismaClient | Prisma.TransactionClient

/**
 * L'accompagnement en cours d'une mère : sa doula actuelle, et elle seule. Un accès actif d'abord, puis le plus long. Le même
 * choix en SQL dans CURRENT_CARE : les deux doivent toujours donner la même doula.
 */
export async function findCare(db: Db, motherId: string, now: Date) {
  const rows = await db.enrollment.findMany({
    where: { userId: motherId, ...currentEnrollment(now) }, orderBy: [{ endsAt: 'desc' }, { id: 'asc' }],
    select: { id: true, doulaId: true, status: true, endsAt: true, doula: { select: { firstName: true, timezone: true, staffStatus: true } } },
  })
  return rows.find(({ status }) => status === 'ACTIVE') ?? rows[0] ?? null
}

/** Une ligne par mère suivie : enrollment_id, mother_id, doula_id. */
export const currentCare = (now: Date) => Prisma.sql`
  SELECT DISTINCT ON (e.user_id) e.id AS enrollment_id, e.user_id AS mother_id, e.doula_id FROM enrollments e
  WHERE e.status <> 'ENDED' AND e.ends_at > ${now} ORDER BY e.user_id, (e.status = 'ACTIVE') DESC, e.ends_at DESC, e.id`

/** Cette cliente est-elle suivie par cette doula, maintenant ? Verrouille son accès : un changement de doula attend la fin, ou est vu ici. */
export async function lockCare(tx: Prisma.TransactionClient, doulaId: string, motherId: string, now: Date): Promise<boolean> {
  await tx.$queryRaw`SELECT 1 FROM enrollments WHERE user_id = ${motherId}::uuid ORDER BY id FOR SHARE`
  return (await findCare(tx, motherId, now))?.doulaId === doulaId
}
