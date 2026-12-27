import { z } from 'zod'
import { cleanMessage } from '../../shared/utils/messages'
import { ANSWER_MAX, ANSWER_STATES, ITEMS_MAX, KIND_MAX, NAME_MAX, NOTES_MAX, PEOPLE_MAX, PHONE_MAX, PLACE_MAX, PLAN_KINDS, QUESTION_MAX, REMINDERS, ROLE_MAX, TASK_MAX, TEXT_MAX } from '../../shared/utils/notebook'

/** Nettoyé avant d'être mesuré, comme un message. Affiché ensuite comme du texte, jamais comme du HTML. */
const text = (max: number) => z.string().max(max * 2).transform(cleanMessage).pipe(z.string().max(max))
const line = (max: number) => z.string().max(max * 2).transform(value => cleanMessage(value).replace(/\s+/g, ' ')).pipe(z.string().max(max))
/** Un numéro s'ouvre d'un geste : seulement ce qu'un téléphone compose. */
const phone = z.string().trim().max(PHONE_MAX).regex(/^(?:\+?[\d\s().-]*)$/)
export const planKind = z.enum(PLAN_KINDS)
export const subjectSchema = z.enum(['plan', 'visit'])

export const answerSchema = z.strictObject({
  type: planKind, promptId: z.string().regex(/^[\w-]{1,24}$/), number: z.int().min(1).max(100_000), rev: z.uuid().nullable(),
  draft: z.strictObject({
    state: z.enum(ANSWER_STATES), picks: z.array(z.string().min(1).max(400)).max(20), text: text(TEXT_MAX),
    people: z.array(z.strictObject({ name: line(NAME_MAX), phone, role: line(ROLE_MAX) })).max(PEOPLE_MAX).transform(people => people.filter(person => person.name || person.phone || person.role)),
  }),
})

const YEARS = 3 * 366 * 86_400_000
const day = z.iso.date().refine(value => Math.abs(Date.parse(value) - Date.now()) < YEARS)
export const whenSchema = z.strictObject({ day, minute: z.int().min(0).max(1439) }).nullable()
export const newVisitSchema = z.strictObject({ kind: line(KIND_MAX), place: line(PLACE_MAX), when: whenSchema })
/** Une ligne vide ne se garde pas, et deux lignes n'ont jamais le même numéro. */
const list = <T extends z.ZodType<{ id: string, text: string }>>(item: T) => z.array(item).max(ITEMS_MAX).transform(items => items.filter(({ text }) => text)).refine(items => new Set(items.map(({ id }) => id)).size === items.length)
export const visitSchema = z.strictObject({
  id: z.uuid(), revision: z.uuid(), when: whenSchema,
  body: z.strictObject({
    kind: line(KIND_MAX), place: line(PLACE_MAX), notes: text(NOTES_MAX),
    questions: list(z.strictObject({ id: z.uuid(), text: line(QUESTION_MAX), state: z.enum(['todo', 'asked', 'moved']), answer: text(ANSWER_MAX) })),
    tasks: list(z.strictObject({ id: z.uuid(), text: line(TASK_MAX), done: z.boolean() })),
  }),
})
export const reminderSchema = z.strictObject({ id: z.uuid(), channel: z.enum(REMINDERS).nullable(), hours: z.union([z.literal(2), z.literal(24), z.literal(48)]) })
