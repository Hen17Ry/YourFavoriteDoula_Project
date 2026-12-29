/** Ce que les écrans et le serveur partagent du programme. Sans Zod : ce fichier arrive dans les pages, et la CSP le bloque. */

/** Les six modules, dans l'ordre. Chacun est une pièce de l'immeuble : son image vient de design/blender/. */
export const ROOMS = {
  'preparer-l-apres': { image: 'module-prepare', tint: 'beurre', shutter: '#9fbfe6' },
  'le-corps-qui-recupere': { image: 'module-body', tint: 'abricot', shutter: '#a9cfae' },
  'nourrir-bebe': { image: 'module-feed', tint: 'brume', shutter: '#c3a9e2' },
  'sommeil-et-organisation': { image: 'module-sleep', tint: 'lilas', shutter: '#9fbfe6' },
  'emotions-et-entourage': { image: 'module-emotions', tint: 'sauge', shutter: '#a9cfae' },
  'place-du-partenaire': { image: 'module-partner', tint: 'rose-peche', shutter: '#c3a9e2' },
} as const
export type ModuleSlug = keyof typeof ROOMS
export const MODULE_SLUGS = Object.keys(ROOMS) as ModuleSlug[]
export const isModuleSlug = (slug: string): slug is ModuleSlug => Object.hasOwn(ROOMS, slug)

export const FORMATS = ['video', 'audio', 'text'] as const
export type Format = typeof FORMATS[number]

/** Un texte sans aucun balisage : des paragraphes et des listes. L'écran les pose lui-même, échappés. */
export type TextBlock = { kind: 'text', text: string } | { kind: 'list', items: string[] } | { kind: 'box', text: string } | { kind: 'link', text: string, href: string }
export interface TextPart { title: string | null, minutes: number, blocks: TextBlock[] }

/** Où en est la mère. Jamais un pourcentage ni un retard. */
export type ProgramState = 'none' | 'waiting' | 'active' | 'rest' | 'done' | 'suspended' | 'ended' | 'paused'
/** `soon` : une date est connue. `preparing` : le contenu n'est pas encore relu. `closed` : accès coupé. */
export type RoomState = 'open' | 'soon' | 'preparing' | 'closed'
/** Pourquoi un module ne s'ouvre pas. */
export type LockReason = 'soon' | 'preparing' | 'suspended' | 'ended' | 'none' | 'paused'

export interface MediaSource { src: string, type: string, height: number | null }
export type Quality = 'auto' | number

/**
 * La source à lire. En automatique : 360p sur un petit écran, en économie de données ou sur un réseau lent, sinon la
 * meilleure. `ceiling` : la qualité a déjà dû baisser pendant la lecture.
 */
export function pickSource(sources: MediaSource[], options: { quality: Quality, isLight: boolean, ceiling?: number, canPlay: (type: string) => boolean }): MediaSource | null {
  const { quality, isLight, ceiling = Infinity, canPlay } = options
  const playable = sources.filter(({ type }) => canPlay(type)).sort((a, b) => (a.height ?? 0) - (b.height ?? 0))
  if (!playable.length) return null
  const limit = quality === 'auto' ? Math.min(ceiling, isLight ? 360 : Infinity) : quality
  return playable.filter(({ height }) => (height ?? 0) <= limit).at(-1) ?? playable[0]!
}
export const listHeights = (sources: MediaSource[]) => [...new Set(sources.flatMap(({ height }) => height ?? []))].sort((a, b) => a - b)

/** « 4 min », « moins d'une minute » se décide à l'écran : ici, des minutes entières, une au moins. */
export const toMinutes = (seconds: number) => Math.max(1, Math.round(seconds / 60))
/** « 1:05 » */
export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Délai d'ouverture d'un module avant sa séance, en jours. */
export const LEAD_DAYS = { min: 0, max: 30, fallback: 3 } as const
export const LEAD_CHOICES = [0, 1, 2, 3, 4, 5, 7, 10, 14, 21, 30]
