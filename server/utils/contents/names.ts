import texts from '../../../i18n/pages/contenus.fr.json' with { type: 'json' }
import type { Body, ContentKind } from '../../../shared/utils/content-fields'
import { sha256 } from '../crypto'

export const say = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')
export const getTitle = (body: Body): string => typeof body.title === 'string' ? body.title : ''
/** L'empreinte du texte de formation : « justificatif vu » ne vaut que pour ce texte. */
export const hashTraining = (body: Body) => sha256(String(body.training ?? ''))
/** Le nom d'un contenu, le même partout. */
export function getContentName({ kind, key }: { kind: ContentKind, key: string }, title: string, owner?: string | null): string {
  if (kind === 'MODULE') return say(texts.module, { title: title || texts.untitled })
  if (kind === 'ARTICLE') return say(texts.article, { title: title || texts.untitled })
  if (kind === 'PROFILE') return say(texts.profile, { name: owner ?? '' })
  if (kind === 'WEEKLY') {
    const [stage, week] = key.slice('weekly:'.length).split('-') as [keyof typeof texts.weekly, string]
    return say(texts.weekly[stage], { n: week })
  }
  return (texts.names as Record<string, string>)[key] ?? key
}
