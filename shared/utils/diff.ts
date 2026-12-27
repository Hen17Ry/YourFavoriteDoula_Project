import type { Block } from './blocks'
import { listBlockTexts } from './blocks'
import type { Body, Field } from './content-fields'

export interface Piece { kind: 'same' | 'added' | 'removed', text: string }
/** Au-delà, comparer mot à mot bloquerait la page : tout l'ancien, puis tout le nouveau. */
const MAX = 4_000_000

/** Compare deux textes, mot à mot. Sans dépendance : la plus longue suite commune suffit. */
export function diffWords(before: string, after: string): Piece[] {
  if (before === after) return before ? [{ kind: 'same', text: before }] : []
  const a = before.match(/\s+|[^\s]+/g) ?? [], b = after.match(/\s+|[^\s]+/g) ?? []
  let start = 0, end = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const x = a.slice(start, a.length - end), y = b.slice(start, b.length - end), pieces: Piece[] = []
  const push = (kind: Piece['kind'], text: string) => {
    const last = pieces.at(-1)
    if (!text) return
    if (last?.kind === kind) last.text += text
    else pieces.push({ kind, text })
  }
  push('same', a.slice(0, start).join(''))
  if (x.length * y.length > MAX) {
    push('removed', x.join(''))
    push('added', y.join(''))
  }
  else {
    const width = y.length + 1, table = new Uint32Array((x.length + 1) * width)
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) table[i * width + j] = x[i] === y[j] ? table[(i + 1) * width + j + 1]! + 1 : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!)
    let i = 0, j = 0
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        push('same', x[i]!)
        i++
        j++
      }
      else if (j >= y.length || (i < x.length && table[(i + 1) * width + j]! >= table[i * width + j + 1]!)) push('removed', x[i++]!)
      else push('added', y[j++]!)
    }
  }
  push('same', a.slice(a.length - end).join(''))
  return pieces
}

type Words = (name: string, value: string) => string
/** Un champ, écrit comme du texte simple : pour comparer deux versions. */
export function toPlain(field: Field, value: unknown, say: Words = (_, text) => text): string {
  if (value === null || value === undefined) return ''
  switch (field.type) {
    case 'blocks': return (value as Block[]).map(block => block.kind === 'link' ? `${block.text} (${block.href})` : listBlockTexts(block).join('\n')).filter(Boolean).join('\n\n')
    case 'lines': return (value as string[]).map(item => field.options ? say(field.name, item) : item).join('\n')
    case 'rows': return (value as Body[]).map(row => field.columns!.map(column => toPlain(column, row[column.name], say)).filter(Boolean).join('\n')).join('\n\n')
    case 'choice': return value ? say(field.name, String(value)) : ''
    case 'check': return value ? '✓' : ''
    case 'image': return (value as { alt: string }).alt
    case 'video':
    case 'audio':
    case 'sheet': return (value as { file: string }).file.slice(0, 8)
    default: return String(value)
  }
}
export const listChanges = (fields: readonly Field[], before: Body, after: Body, say?: Words) => fields.flatMap((field) => {
  const same = JSON.stringify(before[field.name] ?? null) === JSON.stringify(after[field.name] ?? null)
  const pieces = same ? [] : diffWords(toPlain(field, before[field.name], say), toPlain(field, after[field.name], say))
  return pieces.some(({ kind }) => kind !== 'same') ? [{ field, pieces }] : []
})
