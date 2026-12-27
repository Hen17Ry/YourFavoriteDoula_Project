import type { PrismaClient } from '../../prisma/generated/client'

/** La date limite la plus proche, pour l'e-mail. */
export const findNextDeadline = async (db: PrismaClient): Promise<Date | null> =>
  (await db.dispute.findFirst({ where: { status: { in: ['INQUIRY', 'NEEDS_RESPONSE'] }, dueAt: { not: null } }, orderBy: { dueAt: 'asc' }, select: { dueAt: true } }))?.dueAt ?? null
