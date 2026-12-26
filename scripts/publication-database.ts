import type { PrismaClient } from '../prisma/generated/client'
import { readPrices, readSettings } from '../server/utils/settings'
import { getContentStatus } from '../shared/utils/content'
import type { Issue } from './publication'

/** Ce que les pages publiques lisent dans la base : les mêmes lectures que le site, pour que rien ne diffère. */
export async function getDatabaseIssues(db: PrismaClient): Promise<Issue[]> {
  try {
    const { contactEmail } = await readSettings(db)
    const { group, solo } = await readPrices(db)
    const missing = (label: string, detail: string): Issue => ({ kind: 'missing', label, detail })
    return [
      ...group ? [] : [missing('Prix de l\'accompagnement en groupe', 'aucune offre de groupe active avec un prix, dans « Offres »')],
      ...solo ? [] : [missing('Prix de l\'accompagnement individuel', 'aucune offre individuelle active avec un prix, dans « Offres »')],
      ...!contactEmail
        ? [missing('Adresse e-mail de contact', 'à écrire dans « Réglages »')]
        : getContentStatus({ label: '', reviewer: '', note: '', reviewedBy: null, reviewedOn: null, value: contactEmail }) === 'fictional'
          ? [{ kind: 'fictional' as const, label: 'Adresse e-mail de contact', detail: 'fictive, à changer dans « Réglages »' }]
          : [],
    ]
  }
  catch {
    return [{ kind: 'missing', label: 'Base de données', detail: 'illisible : prix et adresse de contact non vérifiés' }]
  }
}
