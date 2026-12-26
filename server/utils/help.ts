import type { PrismaClient } from '../../prisma/generated/client'
import { planAccountNotices } from './account-notices'
import { recordEvent } from './journal'

/** Une doula inquiète prévient l'administrateur. Ni cliente, ni message : elle explique de vive voix. Une demande ouverte à la fois. */
export function askHelp(db: PrismaClient, doulaId: string, now = new Date()): Promise<void> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.helpRequest.createMany({ data: [{ doulaId, createdAt: now }], skipDuplicates: true })
    if (!count) return
    const admins = await tx.user.findMany({ where: { role: 'ADMIN', staffStatus: 'ACTIVE' }, select: { id: true } })
    await planAccountNotices(tx, 'HELP_ASKED', admins.map(({ id }) => id), null, now)
  })
}
export const readHelp = (db: PrismaClient, doulaId: string) => db.helpRequest.findFirst({ where: { doulaId, closedAt: null }, select: { createdAt: true } })

export async function listHelp(db: PrismaClient) {
  const rows = await db.helpRequest.findMany({ where: { closedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true, createdAt: true, doula: { select: { firstName: true } } } })
  return rows.map(({ doula, ...row }) => ({ ...row, firstName: doula.firstName }))
}
/** L'administrateur a joint la doula. */
export function closeHelp(db: PrismaClient, adminId: string, id: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const row = await tx.helpRequest.findFirst({ where: { id, closedAt: null }, select: { doulaId: true } })
    if (!row || !(await tx.helpRequest.updateMany({ where: { id, closedAt: null }, data: { closedAt: now } })).count) return false
    await recordEvent(tx, { actorId: adminId, action: 'help_closed', targetId: row.doulaId })
    return true
  })
}
