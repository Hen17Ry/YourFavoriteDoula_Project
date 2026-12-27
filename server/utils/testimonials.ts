import type { PrismaClient } from '../../prisma/generated/client'
import { recordEvent } from './journal'

const toDay = (date: Date) => date.toISOString().slice(0, 10)
/** Avis réels, saisis avec la date de l'accord écrit. Aucun autre moyen d'en ajouter un. */
export const listTestimonials = async (db: PrismaClient) => (await db.testimonial.findMany({ orderBy: { createdAt: 'desc' }, select: { id: true, author: true, text: true, agreedOn: true, publishedAt: true } })).map(({ agreedOn, publishedAt, ...row }) => ({ ...row, agreedOn: toDay(agreedOn), isOnline: publishedAt !== null }))

export const addTestimonial = async (db: PrismaClient, { author, text, agreedOn }: { author: string, text: string, agreedOn: string }) => (await db.testimonial.create({ data: { author, text, agreedOn: new Date(`${agreedOn}T00:00:00Z`) }, select: { id: true } })).id

/** Un texte déjà saisi ne se corrige pas : c'est le texte exact de la personne. Une erreur : on efface, puis on ressaisit. */
export function publishTestimonial(db: PrismaClient, actorId: string, id: string, isOnline: boolean, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.testimonial.updateMany({ where: { id, publishedAt: isOnline ? null : { not: null } }, data: { publishedAt: isOnline ? now : null } })
    if (count) await recordEvent(tx, { actorId, action: isOnline ? 'testimonial_published' : 'testimonial_removed', targetId: id })
    return count === 1
  })
}
export function removeTestimonial(db: PrismaClient, actorId: string, id: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.testimonial.deleteMany({ where: { id } })
    if (count) await recordEvent(tx, { actorId, action: 'testimonial_removed', targetId: id })
    return count === 1
  })
}
