import baseline from '../../../i18n/pages/signes-alerte.fr.json' with { type: 'json' }
import baseSources from '../../../i18n/pages/sources-alerte.json' with { type: 'json' }
import places from '../../../i18n/pages/ecoute.fr.json' with { type: 'json' }
import type { Body } from '../../../shared/utils/content-fields'

/**
 * Signes d'alerte et lieux d'écoute : des lignes simples dans l'administration, des pays et des parties sur la page. Les deux
 * sens sont ici. Les fichiers du code restent la dernière réserve, si la base et le disque sont en panne.
 */
type Sourced<T> = T & { source: string | string[] }
interface Line { number: string, tel: string, text: string, sms?: boolean, source: string }
interface Sign { text: string, source: string[] }
export interface AlertPage {
  lead: string
  doula: string
  all: { country: string, number: string, tel: string, source: string }[]
  countries: { id: string, name: string, urgent: Line[], listen: Line[] }[]
  other: { name: string, text: string, source: string }
  parts: { id: string, title: string, words?: Sign[], now: Sign[], nowNote?: Sign, soon: Sign[], extra?: { title: string, items: Sign[] }, listen?: boolean }[]
  incomplete: string
  incompleteSource: string[]
  readOn: string
  sources: { id: string, name: string, url: string }[]
}
export interface ListeningPage { countries: { id: string, name: string, lines: Line[], loss: Line[], lossNote?: string }[], otherText: string, readOn: string, sources: { id: string, name: string, url: string }[] }

const join = (source: string | string[]) => [source].flat().join(', ')
const split = (source: string) => source.split(',').map(item => item.trim())
const NAMES = Object.fromEntries(baseline.countries.map(({ id, name }) => [id, name]))
const COUNTRIES = Object.keys(NAMES)

export function flattenAlert(page: Pick<AlertPage, 'lead' | 'doula' | 'other' | 'countries' | 'parts' | 'incomplete' | 'incompleteSource' | 'readOn' | 'sources'>): Body {
  const moral = page.parts.find(({ nowNote }) => nowNote)
  const signs = (part: string, when: string, list: Sourced<{ text: string }>[] = []) => list.map(({ text, source }) => ({ part, when, text, source: join(source) }))
  return {
    lead: page.lead, doula: page.doula,
    numbers: page.countries.flatMap(({ id, urgent, listen }) => ([['urgent', urgent], ['listen', listen]] as const).flatMap(([use, lines]) => lines.map(({ number, tel, text, sms, source }) => ({ country: id, use, number, tel, text, sms: Boolean(sms), source })))),
    other: page.other.text, otherSource: page.other.source,
    signs: page.parts.flatMap(part => [...signs(part.id, 'now', part.now), ...signs(part.id, 'soon', part.soon), ...signs(part.id, 'extra', part.extra?.items)]),
    words: (moral?.words ?? []).map(({ text, source }) => ({ text, source: join(source) })),
    nowNote: moral?.nowNote?.text ?? '', nowNoteSource: join(moral?.nowNote?.source ?? ''),
    incomplete: page.incomplete, incompleteSource: join(page.incompleteSource), readOn: page.readOn, sources: page.sources,
  }
}

export function nestAlert(body: Body): AlertPage {
  const text = body as Record<string, string>
  const numbers = body.numbers as (Line & { country: string, use: string })[], signs = body.signs as { part: string, when: string, text: string, source: string }[]
  const pick = (country: string, use: string): Line[] => numbers.filter(row => row.country === country && row.use === use).map(({ number, tel, text, sms, source }) => ({ number, tel, ...sms ? { sms: true } : {}, text, source }))
  const list = (part: string, when: string): Sign[] => signs.filter(row => row.part === part && row.when === when).map(({ text, source }) => ({ text, source: split(source) }))
  const countries = COUNTRIES.map(id => ({ id, name: NAMES[id]!, urgent: pick(id, 'urgent'), listen: pick(id, 'listen') }))
  return {
    lead: text.lead!, doula: text.doula!,
    // Avant tout choix : le premier numéro d'urgence de chaque pays
    all: countries.map(({ name, urgent: [first] }) => ({ country: name, number: first!.number, tel: first!.tel, source: first!.source })),
    countries,
    other: { name: baseline.other.name, text: text.other!, source: text.otherSource! },
    parts: baseline.parts.map((part) => {
      const extra = list(part.id, 'extra')
      return {
        id: part.id, title: part.title,
        ...part.id === 'moral' ? { words: (body.words as { text: string, source: string }[]).map(({ text, source }) => ({ text, source: split(source) })) } : {},
        now: list(part.id, 'now'),
        ...part.id === 'moral' ? { nowNote: { text: text.nowNote!, source: split(text.nowNoteSource!) } } : {},
        soon: list(part.id, 'soon'),
        ...extra.length ? { extra: { title: baseline.parts[0]!.extra!.title, items: extra } } : {},
        ...part.id === 'moral' ? { listen: true } : {},
      }
    }),
    incomplete: text.incomplete!, incompleteSource: split(text.incompleteSource!), readOn: text.readOn!, sources: body.sources as AlertPage['sources'],
  }
}

export function flattenListening(page: ListeningPage): Body {
  return {
    numbers: page.countries.flatMap(({ id, lines, loss }) => ([['lines', lines], ['loss', loss]] as const).flatMap(([use, list]) => list.map(({ number, tel, text, source }) => ({ country: id, use, number, tel, text, source })))),
    notes: page.countries.flatMap(({ id, lossNote }) => lossNote ? [{ country: id, text: lossNote }] : []),
    otherText: page.otherText, readOn: page.readOn, sources: page.sources,
  }
}
export function nestListening(body: Body): ListeningPage {
  const numbers = body.numbers as (Line & { country: string, use: string })[], notes = body.notes as { country: string, text: string }[]
  const pick = (country: string, use: string) => numbers.filter(row => row.country === country && row.use === use).map(({ number, tel, text, source }) => ({ number, tel, text, source }))
  return {
    countries: COUNTRIES.map((id) => {
      const note = notes.find(({ country }) => country === id)?.text
      return { id, name: NAMES[id]!, lines: pick(id, 'lines'), loss: pick(id, 'loss'), ...note ? { lossNote: note } : {} }
    }),
    otherText: body.otherText as string, readOn: body.readOn as string, sources: body.sources as ListeningPage['sources'],
  }
}

/** La réserve du code. Jamais présentée comme relue. */
export const BASE_ALERT = { ...baseline, readOn: baseSources.readOn, sources: baseSources.list } as unknown as AlertPage
/** Les deux listes de sources se complètent : un lieu d'écoute cite aussi celles des signes d'alerte. */
export const BASE_LISTENING = { ...places, sources: [...places.sources, ...baseSources.list.filter(({ id }) => places.countries.some(({ lines, loss }) => [...lines, ...loss].some(({ source }) => source === id)))] } as unknown as ListeningPage
