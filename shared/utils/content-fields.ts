import { AUTO_NAMES } from './blocks'

/**
 * Tous les contenus du site, champ par champ. L'éditeur, la vérification du serveur, la comparaison et « Avant de publier »
 * lisent cette liste. Les mots (étiquette, exemple, endroit) sont dans i18n/pages/contenus.fr.json. Sans Zod.
 */
export type ContentKind = 'MODULE' | 'WEEKLY' | 'ARTICLE' | 'SITE' | 'LEGAL' | 'ALERT' | 'LISTENING' | 'PROFILE' | 'FIXED'
export type ContentState = 'DRAFT' | 'TO_REVIEW' | 'CHANGES' | 'APPROVED'
export type ReviewDomain = 'HEALTH' | 'LEGAL' | 'TEAM'

export interface Field {
  name: string
  type: 'line' | 'text' | 'blocks' | 'lines' | 'rows' | 'image' | 'video' | 'audio' | 'sheet' | 'captions' | 'choice' | 'check' | 'tel' | 'url' | 'day'
  /** Peut rester vide. */
  optional?: true
  /** Longueur la plus grande, en caractères ; en lignes pour une liste. */
  max?: number
  /** Longueur conseillée, en mots. Un conseil, jamais un blocage. */
  words?: [number, number]
  options?: readonly string[]
  columns?: readonly Field[]
  /** Écrit tout seul pour une nouvelle ligne, puis ne change plus : les réponses des mères y sont attachées. */
  auto?: true
  /** Le nombre de lignes ne change pas : le reste du site en dépend. */
  fixed?: true
}
export type Body = Record<string, unknown>
export interface FileValue { file: string, seconds?: number }
export interface ImageValue { file: string, alt: string, width: number, height: number }

const line = (name: string, max = 120, more: Partial<Field> = {}): Field => ({ name, type: 'line', max, ...more })
const text = (name: string, max = 600, words?: [number, number], more: Partial<Field> = {}): Field => ({ name, type: 'text', max, words, ...more })
const blocks = (name: string, words?: [number, number]): Field => ({ name, type: 'blocks', max: 200, words })
const SOURCES: Field = { name: 'sources', type: 'rows', max: 40, columns: [line('name', 200), { name: 'url', type: 'url' }] }

export const COUNTRY_IDS = ['fr', 'be', 'ch', 'qc'] as const
export const LANGUAGES = ['fr', 'en', 'de', 'it', 'es', 'pt', 'ar', 'nl', 'tr', 'sq', 'lsf'] as const
const COUNTRY: Field = { name: 'country', type: 'choice', options: COUNTRY_IDS }
const NUMBER = [line('number', 24), { name: 'tel', type: 'tel' }, line('text', 200)] satisfies Field[]
/** « ca-guide:14, cdc » : un ou plusieurs noms courts de la liste des sources, avec une page si besoin. */
const SOURCE = line('source', 120)
const NAMED_SOURCES: Field = { ...SOURCES, columns: [line('id', 24), ...SOURCES.columns!] }

/** Les questions d'un plan. Une question corrigée garde son numéro : les réponses déjà données restent liées au texte d'avant. */
const PLAN: Field[] = [
  text('opening', 400, [15, 60]), text('sheetNote', 200, [5, 30]),
  { name: 'prompts', type: 'rows', max: 40, columns: [
    line('id', 24, { fixed: true, auto: true }), line('theme', 60), line('prompt', 160), text('help', 240, undefined, { optional: true }),
    { name: 'format', type: 'choice', options: ['one', 'many', 'text', 'people'] }, text('choices', 800, undefined, { optional: true }), line('short', 40),
  ] }, SOURCES,
]
const LEGAL: Field[] = [line('title', 80), text('description', 200, [10, 30]), text('lead', 300, [5, 25]), blocks('body')]

const BY_KEY: Record<string, Field[]> = {
  'site:entreprise': [line('publisherName'), line('publisherStatus'), text('publisherAddress', 300), line('publisherRegistration'), line('publicationDirector'), text('hosting', 300), text('mediator', 300)],
  'site:paiement': [line('installments'), text('saleTax', 300), text('faqRefund', 900, [15, 60]), text('pausePayments', 400, [10, 40])],
  'site:questions': [{ name: 'questions', type: 'rows', max: 16, columns: [line('question', 160), text('answer', 700, [10, 50])] }],
  'site:seance': [{ name: 'steps', type: 'rows', max: 8, columns: [line('name', 60), text('text', 200, [5, 20])] }, line('length', 80)],
  'site:programme': [{ name: 'modules', type: 'rows', max: 6, fixed: true, columns: [line('id', 24, { fixed: true }), line('name', 60), text('learn', 200, [6, 20]), text('take', 200, [5, 20])] }],
  'site:role': [{ name: 'yes', type: 'lines', max: 10 }, { name: 'no', type: 'lines', max: 10 }, line('answerDelay', 60), line('later', 120)],
  'site:plan-naissance': PLAN,
  'site:plan-apres': PLAN,
  'site:rendez-vous-medicaux': [text('opening', 400, [10, 50]), { name: 'visitKinds', type: 'lines', max: 12 }, { name: 'examples', type: 'lines', max: 12 }, SOURCES],
  'site:equipe': [line('urgentTitle', 80), text('urgentBody', 1000), { name: 'templates', type: 'rows', max: 20, columns: [line('title', 80), text('body', 1000)] }, { name: 'helpProcedure', type: 'lines', max: 12 }, text('pauseHelp', 900)],
}
const BY_KIND: Record<ContentKind, Field[]> = {
  MODULE: [
    line('title', 80), text('summary', 300, [8, 25]), blocks('body', [500, 1200]), text('weeklyAction', 300, [8, 30]),
    { name: 'video', type: 'video' }, { name: 'audio', type: 'audio' }, blocks('transcript'), { name: 'captions', type: 'captions' }, { name: 'sheet', type: 'sheet' }, SOURCES,
  ],
  WEEKLY: [
    line('title', 80), text('body', 1200, [60, 130]), text('action', 300, [5, 25]),
    { name: 'link', type: 'choice', optional: true, options: ['/espace/programme', '/espace/rendez-vous', '/espace/messages', '/signes-alerte'] },
  ],
  ARTICLE: [line('title', 90), text('excerpt', 220, [15, 35]), { name: 'image', type: 'image' }, blocks('body', [400, 1000]), line('author', 60), SOURCES],
  SITE: [], LEGAL,
  ALERT: [
    line('lead', 120), line('doula', 160),
    { name: 'numbers', type: 'rows', max: 40, columns: [COUNTRY, { name: 'use', type: 'choice', options: ['urgent', 'listen'] }, ...NUMBER, { name: 'sms', type: 'check' }, SOURCE] },
    text('other', 400), line('otherSource', 120),
    { name: 'signs', type: 'rows', max: 80, columns: [{ name: 'part', type: 'choice', options: ['toi', 'bebe', 'moral'] }, { name: 'when', type: 'choice', options: ['now', 'soon', 'extra'] }, line('text', 240), SOURCE] },
    { name: 'words', type: 'rows', max: 6, columns: [text('text', 400), SOURCE] },
    line('nowNote', 160), line('nowNoteSource', 120), text('incomplete', 240), line('incompleteSource', 120),
    { name: 'readOn', type: 'day' }, NAMED_SOURCES,
  ],
  LISTENING: [
    { name: 'numbers', type: 'rows', max: 60, columns: [COUNTRY, { name: 'use', type: 'choice', options: ['lines', 'loss'] }, ...NUMBER, SOURCE] },
    { name: 'notes', type: 'rows', optional: true, max: 8, columns: [COUNTRY, text('text', 400)] },
    text('otherText', 300), { name: 'readOn', type: 'day' }, NAMED_SOURCES,
  ],
  PROFILE: [
    { name: 'portrait', type: 'image' }, text('intro', 900, [30, 90]), text('path', 900, [30, 90]), text('training', 600, undefined, { optional: true }),
    { name: 'languages', type: 'lines', max: 8, options: LANGUAGES }, text('love', 600, [15, 60]),
  ],
  // Lu dans le code : personne ne l'écrit ici
  FIXED: [{ name: 'texts', type: 'lines', max: 400 }],
}
export const getFields = (kind: ContentKind, key: string): readonly Field[] => BY_KEY[key] ?? BY_KIND[kind]

export const LEGAL_PAGES = { 'legal:mentions': '/mentions-legales', 'legal:confidentialite': '/confidentialite', 'legal:conditions': '/conditions-de-vente', 'legal:charte': '/charte' } as const
export type LegalKey = keyof typeof LEGAL_PAGES

/** Les contenus qui existent toujours, avec leur relecteur. Modules et semaines s'y ajoutent, un par un. */
export const SINGLE_CONTENTS = [
  { key: 'alert:signes', kind: 'ALERT', domain: 'HEALTH' },
  { key: 'listening:lieux', kind: 'LISTENING', domain: 'HEALTH' },
  { key: 'site:questions', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:programme', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:seance', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:role', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:equipe', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:plan-naissance', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:plan-apres', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:rendez-vous-medicaux', kind: 'SITE', domain: 'HEALTH' },
  { key: 'site:entreprise', kind: 'SITE', domain: 'LEGAL' },
  { key: 'site:paiement', kind: 'SITE', domain: 'LEGAL' },
  { key: 'legal:mentions', kind: 'LEGAL', domain: 'LEGAL' },
  { key: 'legal:confidentialite', kind: 'LEGAL', domain: 'LEGAL' },
  { key: 'legal:conditions', kind: 'LEGAL', domain: 'LEGAL' },
  { key: 'legal:charte', kind: 'LEGAL', domain: 'LEGAL' },
  { key: 'fixed:pause', kind: 'FIXED', domain: 'HEALTH' },
  { key: 'fixed:comptes', kind: 'FIXED', domain: 'LEGAL' },
] as const satisfies { key: string, kind: ContentKind, domain: ReviewDomain }[]

/** Toujours en ligne : on les corrige et on les fait relire, on ne les retire pas. */
export const ALWAYS_ONLINE: readonly ContentKind[] = ['ALERT', 'LISTENING', 'FIXED']
export const isAuto = (name: string) => (AUTO_NAMES as readonly string[]).includes(name)

export const FILE_KINDS = ['IMAGE', 'VIDEO', 'AUDIO', 'SHEET'] as const
export type FileKind = typeof FILE_KINDS[number]
const MB = 1024 * 1024
/** Taille la plus grande, et ce que le téléphone ou l'ordinateur propose de choisir. Le serveur regarde ensuite le vrai contenu. */
export const FILE_RULES: Record<FileKind, { max: number, accept: string }> = {
  IMAGE: { max: 15 * MB, accept: 'image/jpeg,image/png,image/webp' },
  VIDEO: { max: 1024 * MB, accept: 'video/mp4,video/webm' },
  AUDIO: { max: 150 * MB, accept: 'audio/mpeg,audio/mp4,.mp3,.m4a' },
  SHEET: { max: 15 * MB, accept: 'application/pdf' },
}
/** Un morceau d'envoi. Une coupure ne fait recommencer que le dernier. */
export const PART_SIZE = 2 * MB

/** Conseils d'écriture. Jamais un blocage. */
export const LONG_SENTENCE = 22
/** Mots que tout le monde ne connaît pas, dans un texte pour les mères. */
export const HARD_WORDS = ['post-partum', 'postpartum', 'périnatal', 'périnatale', 'périnéal', 'périnée', 'lochies', 'épisiotomie', 'involution', 'primipare', 'multipare', 'parturiente', 'néonatal', 'néonatale', 'nourrisson', 'mastite', 'engorgement', 'hypertension', 'anamnèse', 'pathologie', 'symptomatologie', 'psychoaffectif', 'optimiser', 'holistique', 'préconiser', 'conformément', 'susmentionné']
export function getAdvice(source: string): { words: number, longSentences: string[], hardWords: string[] } {
  const plain = source.trim(), count = (value: string) => value.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0
  const known = plain.toLowerCase()
  return {
    words: count(plain),
    longSentences: plain.split(/(?<=[.!?…])\s+|\n+/).filter(sentence => count(sentence) > LONG_SENTENCE),
    hardWords: HARD_WORDS.filter(word => new RegExp(`(?<![\\p{L}-])${word}(?![\\p{L}-])`, 'u').test(known)),
  }
}
