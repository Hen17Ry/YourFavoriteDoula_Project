import type { PrismaClient } from '../../prisma/generated/client'
import type { PlanKind, Prompt, PromptFormat } from '../../shared/utils/notebook'
import type { Body } from '../../shared/utils/content-fields'
import { getBodySchema } from './contents/clean'
import { readLibrary } from './contents/published'

/** Les questions des plans et les exemples viennent des contenus, avec leur version et leur relecture. */
export const PLAN_KEYS = { BIRTH: 'site:plan-naissance', POSTPARTUM: 'site:plan-apres' } as const satisfies Record<PlanKind, string>
export const VISITS_KEY = 'site:rendez-vous-medicaux'

/** Espaces insécables à la française : un « ? » ne passe jamais seul à la ligne. La personne qui écrit n'a pas à y penser. */
const typo = (text: string) => text.replace(/ (?=[?!:;»])|(?<=«) /g, '\u00A0')

type Row = Record<'id' | 'theme' | 'prompt' | 'help' | 'format' | 'choices' | 'short', string>
export const toPrompts = (body: Body): Prompt[] => (body.prompts as Row[]).filter(({ id, prompt }) => id && prompt)
  .map(({ choices, format, ...row }) => ({ id: row.id, theme: typo(row.theme), prompt: typo(row.prompt), help: typo(row.help), short: typo(row.short), format: (format || 'text') as PromptFormat, choices: typo(choices).split('\n').map(line => line.trim()).filter(Boolean) }))
type Sources = { name: string, url: string }[]
export const toPlanContent = (body: Body, number: number, review: { name: string, at: Date } | null, isDraft: boolean) =>
  ({ number, isDraft, review, opening: typo(String(body.opening)), sheetNote: typo(String(body.sheetNote)), prompts: toPrompts(body), sources: body.sources as Sources })
export type PlanContent = ReturnType<typeof toPlanContent>

/** Null : rien n'est publié. Un brouillon ne sort que sur cette machine : readLibrary() le décide. */
export async function readPlanContent(db: PrismaClient, type: PlanKind): Promise<PlanContent | null> {
  const online = (await readLibrary(db)).contents.get(PLAN_KEYS[type])
  return online ? toPlanContent(online.body, online.number, online.review, online.publishedAt === null) : null
}

/** La question qu'elle avait sous les yeux. Une version plus ancienne compte si elle a pu être montrée : approuvée, ou lue sur cette machine. */
export async function findPrompt(db: PrismaClient, type: PlanKind, number: number, promptId: string): Promise<Prompt | null> {
  const current = await readPlanContent(db, type)
  if (!current) return null
  if (current.number === number) return current.prompts.find(({ id }) => id === promptId) ?? null
  const version = await db.contentVersion.findFirst({
    where: { number, content: { key: PLAN_KEYS[type] }, ...current.isDraft ? {} : { reviews: { some: { decision: 'APPROVED' } } } }, select: { body: true },
  })
  const parsed = version && getBodySchema('SITE', PLAN_KEYS[type]).safeParse(version.body)
  return parsed?.success ? toPrompts(parsed.data).find(({ id }) => id === promptId) ?? null : null
}

export async function readVisitContent(db: PrismaClient) {
  const online = (await readLibrary(db)).contents.get(VISITS_KEY)
  if (!online) return null
  const { opening, visitKinds, examples, sources } = online.body
  return { isDraft: online.publishedAt === null, review: online.review, opening: typo(String(opening)), kinds: visitKinds as string[], examples: examples as string[], sources: sources as Sources }
}
