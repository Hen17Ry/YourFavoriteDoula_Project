import text from '~~/i18n/pages/carnet.fr.json'
import { groupThemes } from '#shared/utils/notebook'
import type { Answer, VisitBody } from '#shared/utils/notebook'
import { formatMoment } from '#shared/utils/zones'

/** Une feuille est faite de lignes : une réponse, une question, une note. Elle choisit celles qui s'impriment. */
export interface SheetLine { key: string, label: string, texts: string[], /** Une case à cocher au stylo. */ box?: 'empty' | 'done' }
export interface SheetPart { title: string, lines: SheetLine[] }

/** Le plan : ses réponses en peu de mots, puis ce qu'elle veut demander. « Je ne sais pas encore » seul n'aide pas un soignant. */
export function toPlanParts(answers: Answer[]): SheetPart[] {
  const told = answers.filter(({ picks, text: words, people }) => picks.length || words || people.length)
  const parts = groupThemes(told).map(({ theme, items }) => ({
    title: theme,
    lines: items.map(({ promptId, short, prompt, picks, text: words, people }) => ({
      key: promptId, label: short || prompt, texts: [picks.join(', '), words, ...people.map(({ name, phone, role }) => [name, phone, role].filter(Boolean).join(', '))].filter(Boolean),
    })),
  }))
  const asks = answers.filter(({ state }) => state === 'ask').map(({ promptId, short, prompt }): SheetLine => ({ key: `ask-${promptId}`, label: short || prompt, texts: [], box: 'empty' }))
  return asks.length ? [...parts, { title: text.sheet.asks, lines: asks }] : parts
}

export function toVisitParts({ questions, notes, tasks }: VisitBody): SheetPart[] {
  return [
    { title: text.sheet.questions, lines: questions.filter(({ state }) => state !== 'moved').map((question): SheetLine => ({ key: question.id, label: question.text, texts: question.answer ? [`${text.sheet.answer} ${question.answer}`] : [], box: question.state === 'asked' ? 'done' : 'empty' })) },
    { title: text.sheet.notes, lines: notes ? [{ key: 'notes', label: '', texts: [notes] }] : [] },
    { title: text.sheet.tasks, lines: tasks.map((task): SheetLine => ({ key: task.id, label: task.text, texts: [], box: task.done ? 'done' : 'empty' })) },
  ].filter(({ lines }) => lines.length)
}
export const getVisitTitle = ({ kind, startsAt, timezone, place }: { kind: string, startsAt: string | null, timezone: string, place: string }) =>
  ({ title: kind || text.visit.untitled, details: [startsAt ? formatMoment(Date.parse(startsAt), timezone) : '', place].filter(Boolean).join(', ') })
