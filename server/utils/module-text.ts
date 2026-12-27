import { isSafeHref, listBlockTexts } from '../../shared/utils/blocks'
import type { TextBlock, TextPart } from '../../shared/utils/program'

/** Mots lus par minute, par quelqu'un de fatigué. */
const PACE = 160
const DRAFT = /à (?:valider|compléter|relire)|lorem ipsum/i
/** Un texte provisoire. Ce module ne peut alors sortir que sur cette machine. */
export const hasDraftText = (...texts: (string | null)[]) => texts.some(text => text !== null && DRAFT.test(text))

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g
// Invisibles : ils peuvent retourner le sens d'un texte ou couper un mot, comme le trait d'union caché de Word
const HIDDEN = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g
export const cleanText = (text: string) => text.replace(/\r\n?/g, '\n').replace(CONTROL, ' ').replace(HIDDEN, '')
const cleanLine = (line: string) => line.replace(/[^\S\u00A0\u202F]+/g, ' ').trim()

/**
 * Découpe un texte écrit simplement : « ## » commence une partie, « - » une ligne de liste, « > » un encadré, « [mots](adresse) »
 * seul sur sa ligne un lien, une ligne vide un paragraphe.
 * Il n'existe aucun autre signe : une balise reste du texte, et l'écran l'affiche telle quelle.
 */
export function parseModuleText(source: string): TextPart[] {
  const parts: { title: string | null, blocks: TextBlock[] }[] = []
  let paragraph: string[] = []
  const current = () => parts.at(-1) ?? parts[parts.push({ title: null, blocks: [] }) - 1]!
  const flush = () => {
    if (paragraph.length) current().blocks.push({ kind: 'text', text: paragraph.join(' ') })
    paragraph = []
  }
  for (const raw of cleanText(source).split('\n')) {
    const line = cleanLine(raw)
    const title = line.match(/^#{1,6} (.+)$/)?.[1], item = line.match(/^[-*•] (.+)$/)?.[1], box = line.match(/^> (.+)$/)?.[1]
    // Une adresse refusée : la ligne reste du texte
    const link = line.match(/^\[([^\]]+)\]\((\S+)\)$/), href = link && isSafeHref(link[2]!) ? link[2]! : null
    if (!line || title || item || box || href) flush()
    if (title) parts.push({ title, blocks: [] })
    else if (item) {
      const { blocks } = current(), last = blocks.at(-1)
      if (last?.kind === 'list') last.items.push(item)
      else blocks.push({ kind: 'list', items: [item] })
    }
    else if (box) current().blocks.push({ kind: 'box', text: box })
    else if (href) current().blocks.push({ kind: 'link', text: link![1]!, href })
    else if (line) paragraph.push(line)
  }
  flush()
  return parts.filter(({ blocks }) => blocks.length).map((part) => {
    const words = part.blocks.flatMap(listBlockTexts).join(' ').split(' ').length
    return { ...part, minutes: Math.max(1, Math.round(words / PACE)) }
  })
}

/** Sous-titres : seulement des repères de temps et du texte. Ni style, ni position, ni balise. */
export function cleanCaptions(source: string): string | null {
  const TIME = /^((?:\d{2}:)?\d{2}:\d{2}\.\d{3}) --> ((?:\d{2}:)?\d{2}:\d{2}\.\d{3})/
  const cues = cleanText(source).split(/\n{2,}/).flatMap((block) => {
    const lines = block.split('\n').map(cleanLine).filter(Boolean)
    const at = lines.findIndex(line => TIME.test(line))
    if (at < 0) return []
    const [, from, to] = lines[at]!.match(TIME)!
    const text = lines.slice(at + 1).map(line => line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'))
    return text.length ? [`${from} --> ${to}\n${text.join('\n')}`] : []
  })
  return cues.length ? `WEBVTT\n\n${cues.join('\n\n')}\n` : null
}
