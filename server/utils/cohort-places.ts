import type { Prisma, PrismaClient } from '../../prisma/generated/client'

type Db = PrismaClient | Prisma.TransactionClient

/** Places prises d'un groupe : inscriptions, et places gardées pendant un paiement. */
export async function countTaken(db: Db, cohortId: string, now: Date, exceptOrderId?: string): Promise<number> {
  const enrolled = await db.enrollment.count({ where: { cohortId, status: { not: 'ENDED' } } })
  const held = await db.order.count({ where: { cohortId, status: 'PENDING', heldUntil: { gt: now }, id: exceptOrderId ? { not: exceptOrderId } : undefined } })
  return enrolled + held
}

/** Verrouille le groupe jusqu'à la fin de la transaction : personne d'autre ne prend de place entre-temps. */
export async function lockCohort(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT 1 FROM cohorts WHERE id = ${id}::uuid FOR UPDATE`
  return tx.cohort.findUniqueOrThrow({ where: { id }, select: { id: true, doulaId: true, capacity: true, status: true, startsAt: true, endsAt: true } })
}
