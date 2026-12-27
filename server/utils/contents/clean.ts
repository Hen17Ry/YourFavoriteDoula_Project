import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AUTO_NAMES, dropMarks, isSafeHref, listBlockTexts, writeBlocks } from '../../../shared/utils/blocks'
import type { Block } from '../../../shared/utils/blocks'
import { getFields } from '../../../shared/utils/content-fields'
import type { Body, ContentKind, Field, ImageValue } from '../../../shared/utils/content-fields'
import { isPastDate } from '../../../shared/utils/content'
import { cleanCaptions, cleanText, hasDraftText } from '../module-text'

/** Une ligne de texte, avec ses espaces insécables : ni caractère caché, ni retour à la ligne, ni signe du format. Une balise reste du texte, affichée telle quelle. */
const cleanLine = (value: string) => dropMarks(cleanText(value).replace(/[^\S\u00A0\u202F]+/g, ' ').trim())
const cleanLines = (value: string) => cleanText(value).split('\n').map(cleanLine).join('\n').replace(/\n{3,}/g, '\n\n').trim()
const lineOf = (max: number) => z.string().max(max * 2).transform(cleanLine).pipe(z.string().max(max))
const textOf = (max: number) => z.string().max(max * 2).transform(cleanLines).pipe(z.string().max(max))

const hrefSchema = z.string().max(500).trim().refine(value => value === '' || isSafeHref(value))
const blockSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('title'), text: lineOf(160) }),
  z.strictObject({ kind: z.literal('text'), text: lineOf(3000) }),
  z.strictObject({ kind: z.literal('box'), text: lineOf(1500) }),
  z.strictObject({ kind: z.literal('list'), items: z.array(lineOf(600)).max(60) }),
  z.strictObject({ kind: z.literal('link'), text: lineOf(160), href: hrefSchema }),
  z.strictObject({ kind: z.literal('auto'), name: z.enum(AUTO_NAMES) }),
])

const EMPTY: Record<Field['type'], unknown> = { line: '', text: '', blocks: [], lines: [], rows: [], image: null, video: null, audio: null, sheet: null, captions: '', choice: '', check: false, tel: '', url: '', day: '' }
export const getEmpty = (field: Field) => EMPTY[field.type]

function getSchema(field: Field): z.ZodType {
  const { type, max = 200, options } = field
  switch (type) {
    case 'line': return field.auto ? lineOf(max).transform(value => value || randomUUID().slice(0, 8)) : lineOf(max)
    case 'text': return textOf(max)
    case 'blocks': return z.array(blockSchema).max(max)
    case 'lines': return options ? z.array(z.enum(options)).max(max).transform(items => options.filter(item => items.includes(item))) : z.array(lineOf(600)).max(max)
    case 'rows': return z.array(z.strictObject(Object.fromEntries(field.columns!.map(column => [column.name, getSchema(column)])))).max(max)
    case 'image': return z.strictObject({ file: z.uuid(), alt: lineOf(300), width: z.int().min(1).max(10_000), height: z.int().min(1).max(10_000) }).nullable()
    case 'video':
    case 'audio': return z.strictObject({ file: z.uuid(), seconds: z.int().min(1).max(6 * 3600) }).nullable()
    case 'sheet': return z.strictObject({ file: z.uuid() }).nullable()
    // Un fichier illisible devient vide, et « Ce qui manque » le dit
    case 'captions': return z.string().max(60_000).transform(value => value.trim() ? cleanCaptions(value) ?? '' : '')
    case 'choice': return z.enum(['', ...options!])
    case 'check': return z.boolean()
    // Écrit avec des espaces ou des tirets, gardé en chiffres
    case 'tel': return z.string().max(40).transform(value => value.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^(?:\+?\d{2,15})?$/))
    case 'url': return z.string().max(500).trim().refine(value => value === '' || (value.startsWith('https://') && isSafeHref(value)))
    case 'day': return z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/)
  }
}
const schemas = new Map<string, z.ZodType<Body>>()
/** Le schéma strict d'un contenu : un champ inconnu est refusé, un champ absent est vide. */
export function getBodySchema(kind: ContentKind, key: string): z.ZodType<Body> {
  const name = kind === 'SITE' ? key : kind, known = schemas.get(name)
  if (known) return known
  const schema = z.strictObject(Object.fromEntries(getFields(kind, key).map(field => [field.name, getSchema(field).default(EMPTY[field.type] as never)]))) as unknown as z.ZodType<Body>
  schemas.set(name, schema)
  return schema
}

/** Les clés toujours dans le même ordre : la base ne garde pas celui d'origine. */
const sortKeys = (value: unknown): unknown => Array.isArray(value)
  ? value.map(sortKeys)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, child]) => [key, sortKeys(child)])) : value
/** Une virgule de plus donne une autre empreinte. */
export const hashBody = (body: unknown) => createHash('sha256').update(JSON.stringify(sortKeys(body))).digest('hex')

const isEmptyValue = (field: Field, value: unknown): boolean => {
  switch (field.type) {
    case 'check': return false
    case 'blocks': return !(value as Block[]).some(block => block.kind === 'auto' || listBlockTexts(block).some(Boolean))
    case 'lines': return !(value as string[]).some(Boolean)
    case 'rows': return !(value as Body[]).length
    default: return !value
  }
}
const NUMBER_KINDS: ContentKind[] = ['ALERT', 'LISTENING']
const digits = (value: string) => value.replace(/\D/g, '')

/**
 * Ce qui empêche d'envoyer ou de publier : un champ vide, à moitié rempli ou faux. Renvoie le nom des champs.
 * Relu à l'envoi, à la publication et avant l'affichage des numéros.
 */
export function findProblems(kind: ContentKind, key: string, body: Body): string[] {
  const problems = new Set<string>()
  for (const field of getFields(kind, key)) {
    const value = body[field.name] ?? EMPTY[field.type]
    if (isEmptyValue(field, value)) {
      if (!field.optional) problems.add(field.name)
      continue
    }
    if (field.type === 'image' && !(value as ImageValue).alt) problems.add(field.name)
    if (field.type === 'lines' && (value as string[]).some(item => !item)) problems.add(field.name)
    if (field.type === 'blocks' && (value as Block[]).some(block => block.kind !== 'auto' && (!listBlockTexts(block).length || listBlockTexts(block).some(item => !item) || (block.kind === 'link' && !isSafeHref(block.href))))) problems.add(field.name)
    if (field.type === 'rows' && (value as Body[]).some(row => field.columns!.some(column => !column.optional && isEmptyValue(column, row[column.name] ?? EMPTY[column.type])))) problems.add(field.name)
    if (field.type === 'day' && !isPastDate(value)) problems.add(field.name)
  }
  // Un choix sans propositions, ou deux questions avec le même numéro : les réponses se mélangeraient
  const prompts = body.prompts as { id: string, format: string, choices: string }[] | undefined ?? []
  if (new Set(prompts.map(({ id }) => id)).size < prompts.length || prompts.some(({ format, choices }) => ['one', 'many'].includes(format) && choices.split('\n').filter(Boolean).length < 2)) problems.add('prompts')
  if (NUMBER_KINDS.includes(kind)) {
    const rows = body.numbers as { country: string, use: string, number: string, tel: string }[] ?? []
    // Le numéro montré et le numéro composé sont le même, avec ou sans l'indicatif du pays
    if (rows.some(({ number, tel }) => !digits(number) || !/^\+?\d{2,15}$/.test(tel) || !digits(tel).endsWith(digits(number).replace(/^0/, '')))) problems.add('numbers')
    // Aucun pays sans numéro
    const main = kind === 'ALERT' ? 'urgent' : 'lines'
    if (['fr', 'be', 'ch', 'qc'].some(country => !rows.some(row => row.country === country && row.use === main))) problems.add('numbers')
    // Chaque source nommée existe dans la liste
    const ids = new Set((body.sources as { id: string }[] ?? []).map(({ id }) => id))
    const check = (name: string, sources: string) => sources.split(',').some(source => !ids.has(source.trim().split(':')[0]!)) && problems.add(name)
    for (const name of ['numbers', 'signs', 'words']) for (const row of body[name] as { source: string }[] ?? []) check(name, row.source)
    for (const name of ['otherSource', 'nowNoteSource', 'incompleteSource']) if (typeof body[name] === 'string') check(name, body[name])
  }
  return [...problems]
}

const listTexts = (value: unknown): string[] => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(listTexts) : []
/** Champs qui contiennent encore « À VALIDER », ou un texte d'exemple. */
export const findDrafts = (body: Body): string[] => Object.entries(body).filter(([, value]) => hasDraftText(...listTexts(value)) || listTexts(value).some(text => /@example\.|lorem ipsum|\bxxx\b/i.test(text))).map(([name]) => name)

/** Titres protégés ou de soignant : visibles seulement si l'administrateur a vu le justificatif. */
const MEDICAL = /\b(?:docteure?|dr|médecin|sages?-femmes?|infirmi(?:er|ère)s?|puéricult(?:eur|rice)s?|gynécologue|obstétricien(?:ne)?|pédiatre|psychologue|psychiatre|psychothérapeute|ostéopathe|kinésithérapeute|physiothérapeute|diététicien(?:ne)?|nutritionniste|consultante? en lactation|ibclc)(?![\p{L}-])/iu
export const findMedicalFields = (body: Body): string[] => ['intro', 'path', 'love'].filter(name => MEDICAL.test(String(body[name] ?? '')))

/** Texte brut d'un champ, pour la comparaison et l'aide à l'écriture. */
export const toModuleText = (blocks: unknown) => writeBlocks(blocks as Block[])

const cleanNote = (text: string) => cleanText(text).trim()
/** Remarque d'un relecteur ou d'un administrateur, passage cité, nom et qualité : du texte simple, rien d'autre. */
export const noteSchema = z.string().max(2000).transform(cleanNote).pipe(z.string().min(2))
export const quoteSchema = z.string().max(600).transform(cleanNote)
export const personSchema = z.string().max(80).transform(text => cleanNote(text).replace(/\s+/g, ' ')).refine(text => !/[<>@]|https?:|www\./i.test(text))
