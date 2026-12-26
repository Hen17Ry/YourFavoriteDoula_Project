import contents from '../../i18n/contenus/fr.json' with { type: 'json' }
import type { PrismaClient } from '../../prisma/generated/client'
import { TEMPLATE_MAX } from '../../shared/utils/messages'

const LINE = { id: true, kind: true, title: true, body: true } as const

/** Les réponses types de la doula. La première fois, elle reçoit celles de départ, qu'elle peut modifier. */
export async function listTemplates(db: PrismaClient, doulaId: string) {
  const { urgent, others } = contents.replyTemplates.value
  // L'index unique de la base laisse une seule réponse « urgence » : deux premières visites en même temps n'en créent qu'une
  const { count } = await db.replyTemplate.createMany({ data: [{ doulaId, kind: 'URGENT', title: urgent.title, body: urgent.body }], skipDuplicates: true })
  if (count) await db.replyTemplate.createMany({ data: others.map(item => ({ doulaId, title: item.title, body: item.body })) })
  return db.replyTemplate.findMany({ where: { doulaId }, orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], select: LINE })
}

/** Renvoie false si la liste est pleine. */
export function addTemplate(db: PrismaClient, doulaId: string, data: { title: string, body: string }): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${doulaId}::uuid FOR UPDATE`
    if (await tx.replyTemplate.count({ where: { doulaId } }) >= TEMPLATE_MAX) return false
    await tx.replyTemplate.create({ data: { ...data, doulaId } })
    return true
  })
}
export const saveTemplate = async (db: PrismaClient, doulaId: string, id: string, data: { title: string, body: string }) => (await db.replyTemplate.updateMany({ where: { id, doulaId }, data })).count === 1
/** Celle qui oriente vers les urgences se modifie, mais ne s'efface pas. */
export const removeTemplate = async (db: PrismaClient, doulaId: string, id: string) => (await db.replyTemplate.deleteMany({ where: { id, doulaId, kind: 'NORMAL' } })).count === 1
