import type { PrismaClient } from '../../../prisma/generated/client'
import type { Block } from '../../../shared/utils/blocks'
import { writeBlocks } from '../../../shared/utils/blocks'
import type { Body, FileValue, ImageValue, LegalKey } from '../../../shared/utils/content-fields'
import type { ModuleSlug } from '../../../shared/utils/program'
import { MODULE_SLUGS } from '../../../shared/utils/program'
import { cleanCaptions, parseModuleText } from '../module-text'
import { nestAlert, nestListening } from './alert'
import { getBodySchema } from './clean'
import type { Writer } from './drafts'
import { canRead } from './drafts'
import { buildLanding, buildLegal, replaceBody } from './published'
import type { PublicArticle } from './published'
import { getTitle } from './names'
import { readable, readReviewer } from './review'
import { toPlanContent } from '../notebook-contents'

/** Lu par getImage() : l'image vient de l'aperçu, pas du site. */
const toImage = (value: unknown) => {
  const image = value as ImageValue | null
  return image ? { ...image, file: `apercu:${image.file}` } : null
}
const toModule = (key: string, body: Body) => {
  const text = body as Record<string, string>, slug = key.slice('module:'.length) as ModuleSlug
  const file = (name: string) => body[name] as FileValue | null, video = file('video'), audio = file('audio'), sheet = file('sheet')
  return {
    slug, position: MODULE_SLUGS.indexOf(slug) + 1, isDraft: false, zone: 'Europe/Paris', title: text.title!, summary: text.summary!,
    parts: parseModuleText(writeBlocks(body.body as Block[])), transcript: parseModuleText(writeBlocks(body.transcript as Block[])), action: text.weeklyAction || null,
    video: video && { seconds: video.seconds ?? null, hasCaptions: cleanCaptions(text.captions!) !== null }, audio: audio && { seconds: audio.seconds ?? null }, hasSheet: sheet !== null,
    sources: body.sources as { name: string, url: string }[], review: null, reference: '', progress: { video: 0, audio: 0, text: 0, last: null, isDone: false },
    files: { video: video?.file ?? null, audio: audio?.file ?? null, sheet: sheet?.file ?? null },
  }
}

/** Ce que la page montrerait avec ce texte. L'équipe voit le brouillon ; un relecteur, la version envoyée et rien d'autre. */
export async function readPreview(db: PrismaClient, actor: Writer, id: string) {
  const isReviewer = actor.role === 'REVIEWER'
  const content = await db.content.findFirst({ where: { id, ...isReviewer ? readable((await readReviewer(db, actor.userId)).domains) : {} }, include: { owner: { select: { id: true, firstName: true } }, submitted: { select: { body: true } } } })
  if (!content || (!isReviewer && !canRead(actor, content))) return null
  const { kind, key } = content, parsed = getBodySchema(kind, key).safeParse(isReviewer ? content.submitted!.body : content.draft)
  if (!parsed.success) return null
  const body = parsed.data, text = body as Record<string, string>
  const base = { id, kind, key, module: null, weekly: null, article: null, profile: null, alert: null, listening: null, legal: null, landing: null, team: null, plan: null, visits: null }
  switch (kind) {
    case 'MODULE': return { ...base, module: toModule(key, body) }
    case 'WEEKLY': return { ...base, weekly: { state: 'message' as const, title: text.title!, body: text.body!, action: text.action!, link: text.link || null } }
    case 'ARTICLE': return { ...base, article: { slug: '', title: getTitle(body), excerpt: text.excerpt!, author: text.author!, image: toImage(body.image), body: body.body as Block[], sources: body.sources as PublicArticle['sources'], updatedAt: new Date(), review: null } }
    case 'PROFILE': return { ...base, profile: { id: content.owner!.id, firstName: content.owner!.firstName, portrait: toImage(body.portrait), intro: text.intro!, path: text.path!, training: text.training || null, languages: body.languages as string[], love: text.love! } }
    case 'ALERT': return { ...base, alert: { page: nestAlert(body), review: null } }
    case 'LISTENING': return { ...base, listening: { page: nestListening(body), review: null } }
    case 'LEGAL': return { ...base, legal: buildLegal(await replaceBody(db, content, body), key as LegalKey) }
    case 'SITE': {
      if (key === 'site:equipe') return { ...base, team: { urgentTitle: text.urgentTitle!, urgentBody: text.urgentBody!, templates: body.templates as { title: string, body: string }[], helpProcedure: body.helpProcedure as string[], pauseHelp: text.pauseHelp! } }
      if (key === 'site:plan-naissance' || key === 'site:plan-apres') return { ...base, plan: toPlanContent(body, 0, null, true) }
      if (key === 'site:rendez-vous-medicaux') return { ...base, visits: { opening: text.opening!, kinds: body.visitKinds as string[], examples: body.examples as string[] } }
      const library = await replaceBody(db, content, body)
      return key === 'site:entreprise' ? { ...base, legal: buildLegal(library, 'legal:mentions') } : { ...base, landing: buildLanding(library) }
    }
    default: return null
  }
}
export type Preview = NonNullable<Awaited<ReturnType<typeof readPreview>>>
