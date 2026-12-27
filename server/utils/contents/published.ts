import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PrismaClient } from '../../../prisma/generated/client'
import type { Block } from '../../../shared/utils/blocks'
import type { Body, ContentKind, ImageValue, LegalKey } from '../../../shared/utils/content-fields'
import { getEnv, isLocalSite } from '../env'
import { BOOKABLE } from '../doulas'
import { PROPOSED_DAYS } from '../settings'
import { getFilesFolder } from '../files/folder'
import { BASE_ALERT, BASE_LISTENING, nestAlert, nestListening } from './alert'
import { findProblems, getBodySchema } from './clean'
import { getTitle, hashTraining } from './names'
import { getPublicName, isNew } from './review'

/**
 * Ce que le site montre, gardé en mémoire. Relu aussitôt après une publication, et toutes les dix secondes au plus. Base en
 * panne ou lente : la dernière version connue. Les numéros d'urgence ont en plus une copie sur le disque, puis celle du code.
 */
export interface Review { name: string, at: Date }
interface Online { id: string, kind: ContentKind, key: string, slug: string | null, body: Body, number: number, publishedAt: Date | null, firstOnlineAt: Date | null, review: Review | null }
export interface PublicImage { file: string, alt: string, width: number, height: number }
export interface PublicDoula { id: string, firstName: string, portrait: PublicImage, intro: string, path: string, training: string | null, languages: string[], love: string, isBookable: boolean }
export interface PublicArticle { slug: string, title: string, excerpt: string, author: string, image: PublicImage, body: Block[], sources: { name: string, url: string }[], updatedAt: Date, review: Review | null }
export interface Library { contents: Map<string, Online>, doulas: PublicDoula[], articles: PublicArticle[], testimonials: { id: string, author: string, text: string }[], images: Set<string>, isKnown: boolean }

const NOTHING: Library = { contents: new Map(), doulas: [], articles: [], testimonials: [], images: new Set(), isKnown: false }
let cached: { library: Library, until: number } | undefined
/** Augmente à chaque publication : une lecture commencée avant ne peut pas remettre l'ancien texte. */
let round = 0
const FRESH = 10_000

const toImage = (value: ImageValue, assets: Map<string, string>): PublicImage | null => {
  const file = assets.get(value.file)
  return file ? { file, alt: value.alt, width: value.width, height: value.height } : null
}

async function load(db: PrismaClient, now = new Date()): Promise<Library> {
  const showDrafts = isLocalSite(getEnv().APP_URL)
  const rows = await db.content.findMany({
    where: { kind: { notIn: ['MODULE', 'WEEKLY', 'FIXED'] }, OR: [{ publishedId: { not: null } }, ...showDrafts ? [{ kind: { in: ['SITE' as const, 'LEGAL' as const] } }] : []] },
    orderBy: [{ firstOnlineAt: 'desc' }, { id: 'asc' }],
    include: { published: { include: { reviews: { where: { decision: 'APPROVED' }, orderBy: { at: 'desc' } } } }, versions: { orderBy: { number: 'desc' }, take: 1, select: { number: true } }, owner: { select: { id: true, firstName: true, staffStatus: true, profile: true } } },
  })
  const reviewers = new Map((await db.reviewer.findMany()).map(row => [row.userId, row]))
  const contents = new Map<string, Online>()
  for (const { published, owner: _, versions, ...row } of rows) {
    const parsed = getBodySchema(row.kind, row.key).safeParse(published?.body ?? row.draft)
    if (!parsed.success) continue
    // Un relecteur arrivé depuis moins d'un jour ne remplace pas encore une approbation plus ancienne
    const approval = published?.reviews.find(({ reviewerId }) => !isNew(reviewers.get(reviewerId)?.joinedAt ?? null, now)), reviewer = approval && reviewers.get(approval.reviewerId)
    contents.set(row.key, {
      id: row.id, kind: row.kind, key: row.key, slug: row.slug, body: parsed.data, number: published?.number ?? versions[0]?.number ?? 1, publishedAt: row.publishedAt, firstOnlineAt: row.firstOnlineAt,
      review: approval && reviewer ? { name: getPublicName(reviewer, row.domain), at: approval.at } : null,
    })
  }
  const wanted = [...contents.values()].flatMap(({ kind, body }) => kind === 'ARTICLE' ? [(body.image as ImageValue).file] : kind === 'PROFILE' ? [(body.portrait as ImageValue).file] : [])
  const assets = new Map((await db.contentFile.findMany({ where: { id: { in: wanted }, kind: 'IMAGE', state: 'READY' }, select: { id: true, assetId: true } })).map(({ id, assetId }) => [id, assetId]))
  const bookable = new Set((await db.user.findMany({ where: BOOKABLE, select: { id: true } })).map(({ id }) => id))

  const doulas = rows.flatMap(({ key, kind, owner }): PublicDoula[] => {
    const body = contents.get(key)?.body as (Record<string, string> & { portrait: ImageValue, languages: string[] }) | undefined
    // Désactivée, ou accord retiré pour sa photo : elle disparaît, sans rien publier de nouveau
    if (kind !== 'PROFILE' || !body || owner?.staffStatus !== 'ACTIVE' || !owner.profile?.photoAgreedAt) return []
    const portrait = toImage(body.portrait, assets)
    if (!portrait) return []
    const isSeen = owner.profile.trainingSeenAt !== null && owner.profile.trainingHash === hashTraining(body)
    return [{ id: owner.id, firstName: owner.firstName, portrait, intro: body.intro!, path: body.path!, training: isSeen && body.training ? body.training : null, languages: body.languages, love: body.love!, isBookable: bookable.has(owner.id) }]
  }).sort((a, b) => a.firstName.localeCompare(b.firstName, 'fr') || a.id.localeCompare(b.id))

  const articles = [...contents.values()].flatMap(({ kind, slug, body, publishedAt, review }): PublicArticle[] => {
    if (kind !== 'ARTICLE') return []
    const image = toImage(body.image as ImageValue, assets), text = body as Record<string, string>
    return image ? [{ slug: slug!, title: getTitle(body), excerpt: text.excerpt!, author: text.author!, image, body: body.body as Block[], sources: body.sources as PublicArticle['sources'], updatedAt: publishedAt!, review }] : []
  })
  return {
    contents, doulas, articles, isKnown: true,
    testimonials: await db.testimonial.findMany({ where: { publishedAt: { not: null } }, orderBy: { publishedAt: 'desc' }, take: 12, select: { id: true, author: true, text: true } }),
    images: new Set([...doulas.map(({ portrait }) => portrait.file), ...articles.map(({ image }) => image.file)]),
  }
}

export async function readLibrary(db: PrismaClient, now = Date.now()): Promise<Library> {
  if (cached && cached.until > now) return cached.library
  const mine = round, last = cached?.library ?? NOTHING
  // Après une publication, une visite simultanée attend sa propre lecture : elle ne montre pas l'ancien texte
  if (cached && cached.until > 0) cached = { library: last, until: now + FRESH }
  let timer: ReturnType<typeof setTimeout> | undefined
  const library = await Promise.race([
    load(db).then(async (fresh) => {
      await keepNumbers(fresh)
      return fresh
    }).catch(() => last),
    new Promise<Library>((resolve) => {
      timer = setTimeout(() => resolve(last), 1500)
    }),
  ])
  clearTimeout(timer)
  if (mine === round) cached = { library, until: now + FRESH }
  return library
}
/** À appeler après tout ce qui change une page publique. */
export function forgetLibrary(): void {
  round++
  if (cached) cached.until = 0
}

type Numbers = { alert: { body: Body, review: Review } | null, listening: { body: Body, review: Review } | null }
const RESCUE = 'numeros-approuves.json'
let kept = ''
/** La dernière version approuvée des numéros, relue seulement si la base ne répond pas au démarrage. */
async function keepNumbers({ contents }: Library): Promise<void> {
  const pick = (key: string) => {
    const content = contents.get(key)
    return content?.review ? { body: content.body, review: content.review } : null
  }
  const text = JSON.stringify({ alert: pick('alert:signes'), listening: pick('listening:lieux') } satisfies Numbers)
  if (text === kept) return
  try {
    const folder = getFilesFolder(), path = join(folder, RESCUE)
    await mkdir(folder, { recursive: true, mode: 0o700 })
    // En deux temps : une coupure ne laisse jamais une moitié de fichier
    await writeFile(`${path}.tmp`, text, { mode: 0o600 })
    await rename(`${path}.tmp`, path)
    kept = text
  }
  catch {
    // Le disque est plein ou protégé : la mémoire et le code suffisent
  }
}
async function readRescue(): Promise<Numbers> {
  try {
    const rescue = JSON.parse(await readFile(join(getFilesFolder(), RESCUE), 'utf8')) as Numbers
    for (const item of [rescue.alert, rescue.listening]) if (item) item.review.at = new Date(item.review.at)
    return rescue
  }
  catch {
    return { alert: null, listening: null }
  }
}

/** Vérifiés encore une fois avant l'affichage : un numéro vide ou mal formé ne sort jamais. */
async function readNumbers<T>(db: PrismaClient, name: 'alert' | 'listening', nest: (body: Body) => T, base: T): Promise<{ page: T, review: Review | null }> {
  const library = await readLibrary(db), key = name === 'alert' ? 'alert:signes' : 'listening:lieux', kind = name === 'alert' ? 'ALERT' : 'LISTENING'
  const online = library.contents.get(key)
  for (const candidate of [online?.review ? { body: online.body, review: online.review } : null, library.isKnown ? null : (await readRescue())[name]]) {
    if (!candidate) continue
    const parsed = getBodySchema(kind, key).safeParse(candidate.body)
    if (parsed.success && !findProblems(kind, key, parsed.data).length) return { page: nest(parsed.data), review: candidate.review }
  }
  return { page: base, review: null }
}
export const readAlert = (db: PrismaClient) => readNumbers(db, 'alert', nestAlert, BASE_ALERT)
export const readListening = (db: PrismaClient) => readNumbers(db, 'listening', nestListening, BASE_LISTENING)

const text = (library: Library, key: string, field: string): string | null => String(library.contents.get(key)?.body[field] ?? '') || null
const list = <T>(library: Library, key: string, field: string): T[] => library.contents.get(key)?.body[field] as T[] | undefined ?? []
const toCard = ({ slug, title, excerpt, image, review, updatedAt }: PublicArticle) => ({ slug, title, excerpt, image, updatedAt, isReviewed: review !== null })

/** Tout ce que la page d'accueil écrit et qui se modifie dans l'administration. */
export const readLanding = async (db: PrismaClient) => buildLanding(await readLibrary(db))
export function buildLanding(library: Library) {
  return {
    doulas: library.doulas.map(({ id, firstName, portrait, intro, path, training, languages, love }) => ({ id, firstName, portrait, intro, path, training, languages, love })),
    role: { yes: list<string>(library, 'site:role', 'yes'), no: list<string>(library, 'site:role', 'no') },
    answerDelay: text(library, 'site:role', 'answerDelay'), later: text(library, 'site:role', 'later'),
    modules: list<{ id: string, name: string, learn: string, take: string }>(library, 'site:programme', 'modules'),
    steps: list<{ name: string, text: string }>(library, 'site:seance', 'steps'), sessionLength: text(library, 'site:seance', 'length'),
    questions: list<{ question: string, answer: string }>(library, 'site:questions', 'questions').filter(({ question, answer }) => question && answer),
    installments: text(library, 'site:paiement', 'installments'), refund: text(library, 'site:paiement', 'faqRefund'), saleTax: text(library, 'site:paiement', 'saleTax'),
    /** Trois au moins : une section de deux articles paraît vide. */
    articles: library.articles.length >= 3 ? library.articles.slice(0, 3).map(toCard) : [],
    testimonials: library.testimonials,
  }
}
export type Landing = ReturnType<typeof buildLanding>

/** Pour le pied de page et le menu : aucun lien vers une section vide. */
export async function readSections(db: PrismaClient) {
  const { articles, doulas } = await readLibrary(db)
  return { hasArticles: articles.length > 0, hasDoulas: doulas.length > 1 }
}
export const readDoulas = async (db: PrismaClient) => (await readLibrary(db)).doulas
export const readArticles = async (db: PrismaClient) => (await readLibrary(db)).articles.map(toCard)
export async function readArticle(db: PrismaClient, slug: string) {
  const { articles } = await readLibrary(db)
  return articles.find(article => article.slug === slug) ?? null
}
export const isPublicImage = async (db: PrismaClient, file: string) => (await readLibrary(db)).images.has(file)

const COMPANY = ['publisherName', 'publisherStatus', 'publisherAddress', 'publisherRegistration'] as const
/** Une page légale, avec ce que le site y écrit lui-même. Null : pas encore publiée. */
export const readLegal = async (db: PrismaClient, key: LegalKey) => buildLegal(await readLibrary(db), key)
export function buildLegal(library: Library, key: LegalKey) {
  const page = library.contents.get(key)
  if (!page) return null
  const company = library.contents.get('site:entreprise')?.body ?? {}, value = (name: string) => String(company[name] ?? '') || null
  const { title, description, lead } = page.body as Record<string, string>
  return {
    title: title!, description: description!, lead: lead!, body: page.body.body as Block[], review: page.review, isDraft: page.publishedAt === null,
    company: COMPANY.map(name => ({ name, value: value(name) })), director: value('publicationDirector'), hosting: value('hosting'), mediator: value('mediator'),
    role: { yes: list<string>(library, 'site:role', 'yes'), no: list<string>(library, 'site:role', 'no') },
    proposedDays: PROPOSED_DAYS.calls,
    training: library.doulas.flatMap(({ firstName, training }) => training ? [{ name: firstName, value: training }] : []),
  }
}
export type LegalPage = NonNullable<ReturnType<typeof buildLegal>>

/** Les versions acceptées par une cliente au moment de payer : « vente-2 », « charte-1 ». */
export async function readTermsVersions(db: PrismaClient): Promise<{ terms: string, charter: string } | null> {
  const { contents } = await readLibrary(db), terms = contents.get('legal:conditions'), charter = contents.get('legal:charte')
  return terms && charter ? { terms: `vente-${terms.number}`, charter: `charte-${charter.number}` } : null
}

/** La même page d'accueil ou la même page légale, avec un brouillon à la place du texte en ligne : pour l'aperçu. */
export async function replaceBody(db: PrismaClient, { id, kind, key }: { id: string, kind: ContentKind, key: string }, body: Body): Promise<Library> {
  const library = await readLibrary(db), before = library.contents.get(key)
  const draft: Online = { slug: null, number: 0, publishedAt: null, firstOnlineAt: null, ...before, id, kind, key, body, review: null }
  return { ...library, contents: new Map(library.contents).set(key, draft) }
}

/** Pour l'équipe : réponses types de départ et marche à suivre. Avant toute relecture, seulement sur cette machine. */
export async function readTeamTexts(db: PrismaClient) {
  const library = await readLibrary(db), body = library.contents.get('site:equipe')?.body
  if (!body) return null
  return body as { urgentTitle: string, urgentBody: string, templates: { title: string, body: string }[], helpProcedure: string[], pauseHelp: string }
}
