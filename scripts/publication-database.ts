import type { PrismaClient } from '../prisma/generated/client'
import { readPrices, readSettings } from '../server/utils/settings'
import { getContentStatus } from '../shared/utils/content'
import { MODULE_SLUGS } from '../shared/utils/program'
import { hasDraftText } from '../server/utils/module-text'
import { getContentState } from '../server/utils/program'
import type { Issue } from './publication'

/** Les six modules, un par un. Tous touchent à la santé : sans nom ni date de relecture, aucun ne sort. */
async function getModuleIssues(db: PrismaClient): Promise<Issue[]> {
  const modules = await db.module.findMany({ where: { slug: { in: MODULE_SLUGS } }, select: { slug: true, translations: { where: { locale: 'FR' } } } })
  return MODULE_SLUGS.flatMap((slug): Issue[] => {
    const row = modules.find(module => module.slug === slug), content = row?.translations[0]
    const label = `Module « ${content?.title ?? slug} »`, file = `voir docs/modules/${slug}.md`
    if (!row || !content) return [{ kind: 'missing', label, detail: file }]
    const { title, summary, body, transcript, captions, weeklyAction, videoAssetId, audioAssetId, sheetAssetId } = content
    const texts = { 'phrase d\'introduction': summary, 'texte': body, 'texte de la vidéo': transcript, 'sous-titres': captions, 'action de la semaine': weeklyAction, 'vidéo': videoAssetId, 'audio': audioAssetId, 'fiche': sheetAssetId }
    const missing = Object.entries(texts).filter(([, text]) => !text?.trim()).map(([name]) => name)
    if (missing.length) return [{ kind: 'missing', label, detail: `${missing.join(', ')} : ${file}` }]
    if (hasDraftText(title, summary, body, transcript, captions, weeklyAction)) return [{ kind: 'fictional', label, detail: `textes d'exemple : ${file}` }]
    return getContentState(row) === 'ready' ? [] : [{ kind: 'unreviewed', label, detail: 'à relire par : doula et soignant, puis à publier' }]
  })
}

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
      ...await getModuleIssues(db),
    ]
  }
  catch {
    return [{ kind: 'missing', label: 'Base de données', detail: 'illisible : prix, adresse de contact et modules non vérifiés' }]
  }
}
