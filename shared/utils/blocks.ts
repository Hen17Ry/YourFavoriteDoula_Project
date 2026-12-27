/** Texte en blocs : tout ce que l'éditeur sait écrire. Ni balise, ni couleur, ni police. Sans Zod : ce fichier arrive dans les pages. */
export type Block
  = | { kind: 'title', text: string }
    | { kind: 'text', text: string }
    | { kind: 'box', text: string }
    | { kind: 'list', items: string[] }
    | { kind: 'link', text: string, href: string }
    /** Une partie que le site écrit lui-même : prix, durée, coordonnées. */
    | { kind: 'auto', name: AutoName }
export type BlockKind = Block['kind']
export const BLOCK_KINDS = ['title', 'text', 'list', 'box', 'link'] as const satisfies BlockKind[]

export const AUTO_NAMES = ['prices', 'role', 'retention', 'alert', 'company', 'director', 'hosting', 'contact', 'mediator', 'training'] as const
export type AutoName = typeof AUTO_NAMES[number]

/** https, e-mail, téléphone, ou une page de ce site. Rien d'autre ne devient un lien, même déjà enregistré. */
export function isSafeHref(href: string): boolean {
  if (/^\/(?!\/)[a-z0-9/#-]{0,200}$/.test(href)) return true
  if (/^tel:\+?\d{2,15}$/.test(href)) return true
  if (/^mailto:[\w.+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(href)) return true
  if (!/^https:\/\/[^\s"'<>\\@]{1,500}$/.test(href)) return false
  try {
    const { protocol, hostname } = new URL(href)
    return protocol === 'https:' && hostname.includes('.')
  }
  catch {
    return false
  }
}

export const listBlockTexts = (block: Block): string[] => block.kind === 'list' ? block.items : block.kind === 'auto' ? [] : [block.text]

/** Un bloc par ligne, avec le signe que parseModuleText() sait relire. Un texte ne peut pas contenir ces signes : voir cleanLine(). */
export const writeBlocks = (blocks: Block[]): string => blocks.map((block) => {
  switch (block.kind) {
    case 'title': return `## ${block.text}`
    case 'text': return block.text
    case 'box': return `> ${block.text}`
    case 'list': return block.items.map(item => `- ${item}`).join('\n')
    case 'link': return `[${block.text}](${block.href})`
    case 'auto': return ''
  }
}).filter(Boolean).join('\n\n')

/** Les signes de ce format, au début d'une ligne : retirés d'un texte, pour qu'un paragraphe reste un paragraphe. */
export const dropMarks = (line: string) => line.replace(/^(?:(?:#{1,6}|[-*•>])\s+)+/, '')
