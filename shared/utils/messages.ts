/** Arrive dans les pages : pas de Zod ici. */
export const MESSAGE_MAX = 4000
/** Elle peut corriger son message pendant ce temps, si sa doula ne l'a pas lu. */
export const EDIT_MINUTES = 15
export const TEMPLATE_TITLE_MAX = 60
export const TEMPLATE_MAX = 20

/**
 * Texte simple : ni signe invisible, ni signe qui change le sens de lecture. Un tel signe pourrait cacher une partie d'une
 * adresse. Celui qui assemble les emojis reste, entre deux emojis seulement.
 */
export const cleanMessage = (value: string) => value.toWellFormed().normalize('NFC')
  .replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n').replace(/\t/g, ' ')
  .replace(/(?<!\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*)\u200D/gu, '')
  .replace(/[\p{Cc}\p{Co}\p{Cn}\p{Cf}]/gu, sign => sign === '\n' || sign === '\u200D' ? sign : '')
  .replace(/ +\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

export type MessagePart = { text: string } | { link: string }
/**
 * Découpe un texte autour de ses adresses https. Elles sont montrées en entier, sous leur forme réelle : une lettre étrangère
 * qui imite un « a » se voit. Rien ne s'ouvre sans un geste.
 */
export function splitLinks(text: string): MessagePart[] {
  const parts: MessagePart[] = []
  let from = 0
  for (const match of text.matchAll(/https:\/\/[^\s<>"'«»]+/g)) {
    const address = match[0].replace(/[).,;:!?\]}…]+$/, '')
    const url = URL.canParse(address) ? new URL(address) : null
    if (!url || url.username || url.password) continue
    if (match.index > from) parts.push({ text: text.slice(from, match.index) })
    parts.push({ link: url.href })
    from = match.index + address.length
  }
  if (from < text.length) parts.push({ text: text.slice(from) })
  return parts
}
