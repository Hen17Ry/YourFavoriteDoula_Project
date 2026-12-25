import type { PrismaClient } from '../../prisma/generated/client'
import { getChanges, recordEvent } from './journal'

/** Offres, dans l'ordre de création. Le nom et le texte viennent des contenus : étape 10. */
export const listOffers = async (db: PrismaClient) => (await db.offer.findMany({
  orderBy: { createdAt: 'asc' },
  select: {
    id: true, type: true, priceCents: true, currency: true, includedAppointments: true, accessMonths: true, isActive: true,
    translations: { where: { locale: 'FR' }, select: { name: true } },
  },
})).map(({ translations, ...offer }) => ({ ...offer, name: translations[0]?.name ?? '' }))

export interface OfferData { priceCents: number, includedAppointments: number, accessMonths: number, isActive: boolean }

/**
 * Change une offre pour les prochains achats. Une commande garde son total, et une inscription son nombre de
 * rendez-vous et sa date de fin : ils ont été copiés au moment de l'achat.
 */
export function updateOffer(db: PrismaClient, actorId: string, id: string, data: OfferData): Promise<boolean> {
  return db.$transaction(async (tx) => {
    // Deux modifications en même temps : le journal garde la vraie ancienne valeur
    await tx.$queryRaw`SELECT 1 FROM offers WHERE id = ${id}::uuid FOR UPDATE`
    const before = await tx.offer.findUnique({ where: { id }, select: { priceCents: true, includedAppointments: true, accessMonths: true, isActive: true } })
    if (!before) return false
    const changes = getChanges<OfferData & Record<string, number | boolean>>({ ...before }, { ...data })
    if (!changes) return true
    await tx.offer.update({ where: { id }, data })
    await recordEvent(tx, { actorId, action: 'offer_updated', targetId: id, details: { changes } })
    return true
  })
}
