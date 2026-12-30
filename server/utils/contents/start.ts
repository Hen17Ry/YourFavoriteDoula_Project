import locale from '../../../i18n/locales/fr.json' with { type: 'json' }
import pauseTexts from '../../../i18n/pages/pause.fr.json' with { type: 'json' }
import charter from '../../../prisma/depart/charte.json' with { type: 'json' }
import terms from '../../../prisma/depart/conditions-de-vente.json' with { type: 'json' }
import privacy from '../../../prisma/depart/confidentialite.json' with { type: 'json' }
import notebook from '../../../prisma/depart/carnet.json' with { type: 'json' }
import questions from '../../../prisma/depart/questions.json' with { type: 'json' }
import given from '../../../prisma/depart/contenus.json' with { type: 'json' }
import notice from '../../../prisma/depart/mentions-legales.json' with { type: 'json' }
import type { Prisma, PrismaClient } from '../../../prisma/generated/client'
import type { AutoName, Block } from '../../../shared/utils/blocks'
import { getFields, SINGLE_CONTENTS } from '../../../shared/utils/content-fields'
import type { Body, ContentKind, LEGAL_PAGES } from '../../../shared/utils/content-fields'
import { MODULE_SLUGS } from '../../../shared/utils/program'
import { parseModuleText } from '../module-text'
import { WEEKS } from '../weekly-rules'
import { BASE_ALERT, BASE_LISTENING, flattenAlert, flattenListening } from './alert'
import { getBodySchema, getEmpty, hashBody } from './clean'
import { askReview, keepVersion, lockContent, PATIENT } from './drafts'

/**
 * Les textes de départ, écrits aux étapes 3 à 9 dans des fichiers et gardés dans prisma/depart/. « pnpm contents:prepare » les
 * recopie dans la base, une fois, en brouillon : aucun n'est approuvé. Ensuite, seule la base compte.
 */
type Part = string | { list: string[] } | { contents: string[] } | { prices: true } | { role: true } | { retention: true } | { alert: true }
export interface LegalFile { title: string, description: string, lead: string, sections: { title: string, body: Part[] }[] }
const COMPANY = ['publisherName', 'publisherStatus', 'publisherAddress', 'publisherRegistration']
const AUTO: Record<string, AutoName> = { publicationDirector: 'director', hosting: 'hosting', contactEmail: 'contact', mediator: 'mediator', doulaTraining: 'training' }

function toBlocks(part: Part): Block[] {
  if (typeof part === 'string') return [{ kind: 'text', text: part }]
  if ('list' in part) return [{ kind: 'list', items: part.list }]
  if ('contents' in part) return part.contents.join() === COMPANY.join() ? [{ kind: 'auto', name: 'company' }] : part.contents.map(key => ({ kind: 'auto', name: AUTO[key]! }))
  return [{ kind: 'auto', name: Object.keys(part)[0] as AutoName }]
}
export const toLegalBody = ({ title, description, lead, sections }: LegalFile): Body => ({ title, description, lead, body: sections.flatMap(section => [{ kind: 'title' as const, text: section.title }, ...section.body.flatMap(toBlocks)]) })
const LEGAL_FILES: Record<keyof typeof LEGAL_PAGES, unknown> = { 'legal:mentions': notice, 'legal:confidentialite': privacy, 'legal:conditions': terms, 'legal:charte': charter }

const listTexts = (value: unknown): string[] => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(listTexts) : []
/** Textes qui restent dans le code. Une phrase changée par un développeur demande une nouvelle relecture, toute seule. */
export const FIXED_TEXTS: Record<string, string[]> = { 'fixed:pause': listTexts(pauseTexts), 'fixed:comptes': listTexts(locale.account) }

/** Ce qui se touche. Le reste, titres compris, se lit seulement. */
const BUTTON = /^(?:submit|confirm|back|write|allow|refuse|add|change|see|retry|resend|enable|disable|closeOne|closeOthers|useBrowser|delete|datesErase|agendaLink|resumeOpen|resumedNext|resumeBack|loginLink)$|(?:Action|Submit)$/
const WARNING = /Error$|^(?:wrong|expired|emailSame)$/
export type LineKind = 'button' | 'warning'
const KINDS = new Map<string, LineKind>()
/** Seulement pour aider à lire : une phrase déjà rangée garde son premier rôle. */
function noteKinds(value: unknown, name = ''): void {
  if (typeof value === 'string') {
    const kind = BUTTON.test(name) ? 'button' : WARNING.test(name) ? 'warning' : null
    if (kind && !KINDS.has(value)) KINDS.set(value, kind)
  }
  else if (value && typeof value === 'object') for (const [key, part] of Object.entries(value)) noteKinds(part, key)
}
noteKinds(pauseTexts)
noteKinds(locale.account)
/** Bouton ou message d'erreur : un relecteur doit savoir où la phrase apparaît. */
export const getLineKinds = (lines: string[]): Record<string, LineKind> => Object.fromEntries(lines.flatMap(line => KINDS.has(line) ? [[line, KINDS.get(line)!]] : []))

/** Les phrases d'une version, rangées par écran. Une phrase qui n'est plus dans le code, ou qui sert partout, reste à la fin, sans titre. */
export function groupFixed(key: string, lines: string[]): { title: string | null, lines: string[] }[] {
  const left = new Set(lines), groups: { title: string | null, lines: string[] }[] = []
  for (const part of Object.values(key === 'fixed:pause' ? pauseTexts : locale.account)) {
    if (typeof part === 'string') continue
    const found = listTexts(part).filter(line => left.delete(line)), title = 'title' in part ? part.title : null
    if (found.length) groups.push({ title, lines: found.filter(line => line !== title) })
  }
  return left.size ? [...groups, { title: null, lines: [...left] }] : groups
}

const ask = (key: keyof typeof questions, answer: string | null) => ({ question: questions[key].q.replace('{price}', '{prix}'), answer: answer ?? '' })
const { replyTemplates: { value: templates }, doulaRole: { value: role } } = given
const SITE: Record<string, Body> = {
  'site:entreprise': Object.fromEntries([...COMPANY, 'publicationDirector', 'hosting', 'mediator'].map(key => [key, (given as unknown as Record<string, { value: string | null }>)[key]!.value ?? ''])),
  'site:paiement': { installments: given.installments.value, saleTax: given.saleTax.value ?? '', faqRefund: given.faqRefund.value ?? '', pausePayments: given.pausePayments.value },
  'site:questions': { questions: [
    ask('price', given.faqPrice.value), ask('time', given.faqTime.value), ask('miss', given.faqMiss.value), ask('first', given.faqFirst.value),
    ask('partner', given.faqPartner.value), ask('midwife', given.faqMidwife.value), ask('privacy', questions.privacy.a),
  ] },
  'site:seance': { steps: given.session.value, length: given.sessionLength.value ?? '' },
  'site:programme': { modules: given.modules.value },
  'site:role': { yes: role.yes, no: role.no, answerDelay: given.answerDelay.value, later: given.later.value },
  'site:plan-naissance': notebook.naissance, 'site:plan-apres': notebook.apres, 'site:rendez-vous-medicaux': notebook.rendezVous,
  'site:equipe': { urgentTitle: templates.urgent.title, urgentBody: templates.urgent.body, templates: templates.others, helpProcedure: given.helpProcedure.value, pauseHelp: given.pauseHelp.value },
}
export function getStartBody(kind: ContentKind, key: string): Body {
  switch (kind) {
    case 'SITE': return SITE[key]!
    case 'LEGAL': return toLegalBody(LEGAL_FILES[key as keyof typeof LEGAL_PAGES] as LegalFile)
    case 'ALERT': return flattenAlert(BASE_ALERT)
    case 'LISTENING': return flattenListening(BASE_LISTENING)
    case 'FIXED': return { texts: FIXED_TEXTS[key]! }
    default: return Object.fromEntries(getFields(kind, key).map(field => [field.name, getEmpty(field)]))
  }
}

/** Numéro de version de départ : les achats déjà faits citent « vente-2 » et « charte-1 ». */
const FIRST_NUMBERS: Record<string, number> = { 'legal:conditions': 2 }

export interface NewContent { kind: ContentKind, key: string, domain: 'HEALTH' | 'LEGAL' | 'TEAM', position: number, body: Body, ownerId?: string, slug?: string, savedBy?: string }
/** Crée un contenu et sa première version. Déjà là : rien ne change. */
export async function createContent(tx: Prisma.TransactionClient, { body, savedBy, ...content }: NewContent): Promise<string | null> {
  const clean = getBodySchema(content.kind, content.key).parse(body), authorIds = savedBy ? [savedBy] : []
  const { count } = await tx.content.createMany({ data: [{ ...content, draft: clean as Prisma.InputJsonObject, savedBy, authorIds }], skipDuplicates: true })
  if (!count) return null
  const { id } = await tx.content.findUniqueOrThrow({ where: { key: content.key }, select: { id: true } })
  await tx.contentVersion.create({ data: { contentId: id, number: FIRST_NUMBERS[content.key] ?? 1, body: clean as Prisma.InputJsonObject, hash: hashBody(clean), savedBy, authorIds } })
  return id
}

export const listWeeks = () => (['PREGNANCY', 'POSTPARTUM'] as const).flatMap(stage => Array.from({ length: WEEKS[stage].to - WEEKS[stage].from + 1 }, (_, index) => ({ stage, week: WEEKS[stage].from + index })))

/** Un module ou un message déjà écrit dans la base devient le premier brouillon, mot pour mot. */
function fromModule(row: Prisma.ModuleTranslationGetPayload<object> | undefined): Body | null {
  if (!row) return null
  const toFile = (assetId: string | null, seconds: number | null) => assetId ? { assetId, seconds: seconds ?? 1 } : null
  const blocksOf = (text: string) => parseModuleText(text).flatMap(({ title, blocks }): Block[] => [...title ? [{ kind: 'title' as const, text: title }] : [], ...blocks])
  return {
    title: row.title, summary: row.summary, body: blocksOf(row.body), weeklyAction: row.weeklyAction, transcript: blocksOf(row.transcript), captions: row.captions, sources: row.sources,
    video: toFile(row.videoAssetId, row.videoSeconds), audio: toFile(row.audioAssetId, row.audioSeconds), sheet: toFile(row.sheetAssetId, null),
  }
}

/**
 * Prépare la base : tout ce que le site doit contenir existe, en brouillon. Peut être relancée : elle n'écrase jamais rien.
 * Les fichiers déjà choisis pour un module sont repris avec leur numéro.
 */
export async function prepareContents(db: PrismaClient): Promise<{ created: number, total: number }> {
  const result = await db.$transaction(async (tx) => {
    let created = 0, total = 0
    const add = async (content: NewContent) => {
      total++
      const id = await createContent(tx, content)
      if (id) created++
      return id
    }
    for (const [position, slug] of MODULE_SLUGS.entries()) {
      const module = await tx.module.upsert({ where: { slug }, create: { slug, position: position + 1 }, update: {}, select: { id: true, translations: { where: { locale: 'FR' } } } })
      const known = fromModule(module.translations[0])
      const name = given.modules.value[position]!.name, key = `module:${slug}`
      const body = known ?? { ...getStartBody('MODULE', key), title: name }
      const files = ['video', 'audio', 'sheet'] as const, assets = files.map(field => body[field] as { assetId: string, seconds: number } | null)
      for (const field of files) body[field] = null
      const id = await add({ kind: 'MODULE', key, domain: 'HEALTH', position, body })
      if (!id || !assets.some(Boolean)) continue
      // Les fichiers appartiennent au contenu : ils se créent après lui, puis le brouillon les cite
      for (const [index, field] of files.entries()) {
        const asset = assets[index]
        if (!asset) continue
        const file = await tx.contentFile.create({ data: { contentId: id, kind: field.toUpperCase() as 'VIDEO', state: 'READY', assetId: asset.assetId, label: asset.assetId, size: 1, received: 1, uploadedBy: '00000000-0000-0000-0000-000000000000' }, select: { id: true } })
        body[field] = field === 'sheet' ? { file: file.id } : { file: file.id, seconds: asset.seconds }
      }
      const clean = getBodySchema('MODULE', key).parse(body)
      await tx.content.update({ where: { id }, data: { draft: clean as Prisma.InputJsonObject } })
      await tx.contentVersion.create({ data: { contentId: id, number: 2, body: clean as Prisma.InputJsonObject, hash: hashBody(clean) } })
    }
    for (const [position, { stage, week }] of listWeeks().entries()) {
      const row = await tx.weeklyMessage.findUnique({ where: { stage_week: { stage, week } }, select: { translations: { where: { locale: 'FR' } } } })
      const text = row?.translations[0], key = `weekly:${stage}-${week}`
      await add({ kind: 'WEEKLY', key, domain: 'HEALTH', position, body: text ? { title: text.title, body: text.body, action: text.action, link: text.link ?? '' } : getStartBody('WEEKLY', key) })
    }
    for (const [position, { key, kind, domain }] of SINGLE_CONTENTS.entries()) await add({ kind, key, domain, position, body: getStartBody(kind, key) })
    return { created, total }
  }, { maxWait: 10_000, timeout: 60_000 })
  await submitCodeTexts(db)
  return result
}

/**
 * Les textes qui restent dans le code vont seuls chez leur relecteur : la première fois, puis dès qu'un développeur change une
 * phrase. Appelée par « pnpm contents:prepare » et par le worker.
 */
export function submitCodeTexts(db: PrismaClient, now = new Date()): Promise<number> {
  return db.$transaction(async (tx) => {
    let sent = 0
    for (const { id: known } of await tx.content.findMany({ where: { kind: 'FIXED' }, orderBy: { key: 'asc' }, select: { id: true } })) {
      const content = (await lockContent(tx, known))!, body = { texts: FIXED_TEXTS[content.key] ?? [] }
      if (content.submitted?.hash === hashBody(body)) continue
      const version = await keepVersion(tx, content, body)
      await tx.content.update({ where: { id: content.id }, data: { draft: body, state: 'TO_REVIEW', submittedId: version.id, savedAt: now } })
      await askReview(tx, content.domain, now)
      sent++
    }
    return sent
  }, PATIENT)
}
