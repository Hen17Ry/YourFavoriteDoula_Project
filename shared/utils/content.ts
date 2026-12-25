/** Contenus fournis par la cliente, la doula, un soignant ou un juriste : i18n/contenus/fr.json. */
export interface ContentEntry<T = unknown> {
  label: string
  /** Qui doit relire ce contenu. */
  reviewer: string
  /** `null` : le contenu manque. */
  value: T | null
  /** Ce qui reste à faire, affiché en développement seulement. */
  note: string
  reviewedBy: string | null
  reviewedOn: string | null
  health?: boolean
}

export type ContentStatus = 'missing' | 'fictional' | 'unreviewed' | 'ready'

const PLACEHOLDER = /à (?:valider|compléter|relire)|exemple|example|lorem|fictif|fictive|xxx|\btodo\b/i

const listTexts = (value: unknown): string[] => typeof value === 'object' && value
  ? Object.values(value).flatMap(listTexts)
  : typeof value === 'string' ? [value] : []

const isEmpty = (value: unknown) => value === null || value === undefined
  || (typeof value === 'string' && !value.trim())
  || (typeof value === 'object' && !Object.keys(value as object).length)

/** Date écrite AAAA-MM-JJ, réelle et déjà passée. */
export function isPastDate(value: unknown, now = new Date()): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && date <= now
}

/** Un texte provisoire, laissé par erreur dans un contenu ou une traduction. */
export const isPlaceholder = (text: string) => PLACEHOLDER.test(text)

export function getContentStatus(entry: ContentEntry, now = new Date()): ContentStatus {
  if (isEmpty(entry.value) || listTexts(entry.value).some(text => !text.trim())) return 'missing'
  if (listTexts(entry.value).some(isPlaceholder)) return 'fictional'
  const reviewer = entry.reviewedBy?.trim()
  return reviewer && !isPlaceholder(reviewer) && isPastDate(entry.reviewedOn, now) ? 'ready' : 'unreviewed'
}
