import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CodeIssue } from '../server/utils/contents/tasks'

/** Chaque texte d'un fichier, avec son chemin : « parts.0.title ». */
const listTexts = (value: unknown, path = ''): [string, string][] => typeof value === 'string'
  ? [[path, value]]
  : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, child]) => listTexts(child, path ? `${path}.${key}` : key)) : []

/** « Contenus » nomme « À VALIDER » pour l'expliquer. Numéros et lieux d'écoute se corrigent dans l'administration : le fichier ne sert plus que de départ et de dernière réserve. */
const NOT_CODE = ['contenus.fr.json', 'editeur.fr.json', 'signes-alerte.fr.json', 'ecoute.fr.json']

/** Un texte provisoire oublié dans une traduction, un e-mail ou une page. Le reste se lit dans la base : server/utils/contents/tasks.ts. */
export function getCodeIssues(root = process.cwd()): CodeIssue[] {
  return ['i18n/locales', 'i18n/mails', 'i18n/pages'].flatMap(folder => readdirSync(join(root, folder)).filter(name => name.endsWith('.json')).flatMap(file =>
    listTexts(JSON.parse(readFileSync(join(root, folder, file), 'utf8')))
      .filter(([path, text]) => !NOT_CODE.includes(file) && (/À (?:VALIDER|COMPLÉTER|RELIRE)/.test(text) || (folder.endsWith('pages') && /lorem|xxx/i.test(text))) && path)
      .map(([path]) => ({ where: `${folder}/${file}, ${path}` })),
  ))
}
