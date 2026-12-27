/** « Mon carnet » : ce que les écrans et le serveur partagent. Sans Zod : ce fichier arrive dans les pages, et la CSP le bloque. */
export type PlanKind = 'BIRTH' | 'POSTPARTUM'
export const PLAN_KINDS = ['BIRTH', 'POSTPARTUM'] as const satisfies PlanKind[]
export const PLAN_PATHS = { BIRTH: '/espace/carnet/naissance', POSTPARTUM: '/espace/carnet/apres' } as const

export const PROMPT_FORMATS = ['one', 'many', 'text', 'people'] as const
export type PromptFormat = typeof PROMPT_FORMATS[number]
/** Une question, telle qu'elle est écrite dans les contenus. */
export interface Prompt { id: string, theme: string, prompt: string, help: string, format: PromptFormat, choices: string[], short: string }

export interface Person { name: string, phone: string, role: string }
export const ANSWER_STATES = ['answered', 'unsure', 'ask'] as const
export type AnswerState = typeof ANSWER_STATES[number]
/** Ce qu'elle écrit. */
export interface Draft { state: AnswerState, picks: string[], text: string, people: Person[] }
/** Ce qui est gardé : sa réponse, avec la question exacte qu'elle a lue. `rev` change à chaque écriture. */
export interface Answer extends Draft { promptId: string, number: number, theme: string, prompt: string, short: string, format: PromptFormat, rev: string, at: string }

export const TEXT_MAX = 2000, PEOPLE_MAX = 12, NAME_MAX = 60, PHONE_MAX = 30, ROLE_MAX = 120
export const emptyDraft = (): Draft => ({ state: 'answered', picks: [], text: '', people: [] })
export const isEmptyDraft = ({ state, picks, text, people }: Draft) => state === 'answered' && !picks.length && !text && !people.length
/** La question a-t-elle changé depuis sa réponse ? Un changement ailleurs dans le texte ne compte pas. */
export const isSamePrompt = (answer: Answer, { prompt, format, choices }: Prompt) =>
  answer.prompt === prompt && answer.format === format && answer.picks.every(pick => choices.includes(pick))
export const toDraft = ({ state, picks, text, people }: Draft): Draft => ({ state, picks: [...picks], text, people: people.map(person => ({ ...person })) })

/** Les questions d'un même thème se suivent : l'ordre des contenus est gardé. */
export function groupThemes<T extends { theme: string }>(items: T[]): { theme: string, items: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const item of items) groups.set(item.theme, [...groups.get(item.theme) ?? [], item])
  return [...groups].map(([theme, list]) => ({ theme, items: list }))
}

/** `moved` : reportée au rendez-vous suivant. Elle reste ici, pour mémoire. */
export type QuestionState = 'todo' | 'asked' | 'moved'
export interface VisitQuestion { id: string, text: string, state: QuestionState, answer: string }
export interface VisitTask { id: string, text: string, done: boolean }
export interface VisitBody { kind: string, place: string, questions: VisitQuestion[], notes: string, tasks: VisitTask[] }
export const emptyVisit = (): VisitBody => ({ kind: '', place: '', questions: [], notes: '', tasks: [] })
export const VISITS_MAX = 100, ITEMS_MAX = 30, KIND_MAX = 80, PLACE_MAX = 200, QUESTION_MAX = 300, ANSWER_MAX = 1500, NOTES_MAX = 5000, TASK_MAX = 200

export const REMINDERS = ['EMAIL', 'WEB_PUSH'] as const
export type Reminder = typeof REMINDERS[number]
/** Deux heures avant, la veille à la même heure, ou l'avant-veille. */
export const REMINDER_HOURS = [2, 24, 48] as const
export type ReminderHours = typeof REMINDER_HOURS[number]
