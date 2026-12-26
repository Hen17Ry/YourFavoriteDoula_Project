import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { getContentStatus } from '../shared/utils/content'
import type { ContentEntry, ContentStatus } from '../shared/utils/content'

export interface Issue { kind: Exclude<ContentStatus, 'ready'>, label: string, detail: string }

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>

/** Chaque texte d'un fichier, avec son chemin : « parts.0.title ». */
const listTexts = (value: unknown, path = ''): [string, string][] => typeof value === 'string'
  ? [[path, value]]
  : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, child]) => listTexts(child, path ? `${path}.${key}` : key)) : []

/** Contenus manquants, fictifs ou non relus. Le site ne peut être publié que si la liste est vide. */
export function getPublicationIssues(root = process.cwd()): Issue[] {
  const contents = Object.entries(read(join(root, 'i18n/contenus/fr.json')) as Record<string, ContentEntry>)
  const issues: Issue[] = contents.flatMap(([key, entry]) => {
    const kind = getContentStatus(entry)
    return kind === 'ready' ? [] : [{ kind, label: entry.label, detail: kind === 'unreviewed' ? `à relire par : ${entry.reviewer}` : `${key}, dans i18n/contenus/fr.json` }]
  })

  const portrait = contents.find(([key]) => key === 'doulaPortrait')?.[1].value as { file?: string } | null
  if (portrait && !(portrait.file && existsSync(join(root, 'public', basename(portrait.file))))) {
    issues.push({ kind: 'missing', label: 'Photo de la doula', detail: 'fichier introuvable dans public/' })
  }

  // Un texte provisoire oublié dans une traduction ou une page
  for (const folder of ['i18n/locales', 'i18n/mails', 'i18n/pages']) {
    for (const file of readdirSync(join(root, folder)).filter(name => name.endsWith('.json'))) {
      for (const [path, text] of listTexts(read(join(root, folder, file)))) {
        if (/À (?:VALIDER|COMPLÉTER|RELIRE)/.test(text) || (folder.endsWith('pages') && /lorem|xxx/i.test(text))) {
          issues.push({ kind: 'missing', label: `${folder}/${file}`, detail: `${path} : « ${text} »` })
        }
      }
    }
  }
  // Étape 6B : cette ligne disparaît avec le premier vrai prestataire
  issues.push({ kind: 'fictional', label: 'Paiement', detail: 'le prestataire est simulé : aucun argent n\'arrive. Un vrai prestataire est prévu à l\'étape 6B' })
  // Étape 13 : celle-ci disparaît avec le vrai service de vidéos
  issues.push({ kind: 'fictional', label: 'Vidéos et audios', detail: 'les fichiers viennent de cette machine. Un vrai service est prévu à l\'étape 13' })
  return issues
}
