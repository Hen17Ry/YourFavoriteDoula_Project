/** Heures locales et changements d'heure, avec la seule base de fuseaux du moteur JavaScript. */
const formatters = new Map<string, Intl.DateTimeFormat>()
function getFormatter(zone: string) {
  let formatter = formatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    formatters.set(zone, formatter)
  }
  return formatter
}

/** L'heure affichée par une horloge de ce fuseau, écrite comme si elle était en temps universel. */
function toLocal(time: number, zone: string): number {
  const parts = Object.fromEntries(getFormatter(zone).formatToParts(time).map(({ type, value }) => [type, Number(value)]))
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!)
}

const DAY = 24 * 60 * 60_000

/** « 2027-03-28 » */
export const getLocalDay = (time: number, zone: string) => new Date(toLocal(time, zone)).toISOString().slice(0, 10)
export const getLocalMinute = (time: number, zone: string) => Math.floor(toLocal(time, zone) % DAY / 60_000)
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
/** 1 : lundi, 7 : dimanche. */
export const getWeekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7

/**
 * Moment exact d'une heure locale. Une heure qui existe deux fois, en automne : la première. Une heure qui
 * n'existe pas, au printemps : elle avance d'autant que l'horloge.
 */
export function fromLocal(day: string, minute: number, zone: string): number {
  const local = Date.parse(`${day}T00:00:00Z`) + minute * 60_000
  const before = toLocal(local - DAY, zone) - (local - DAY)
  const after = toLocal(local + DAY, zone) - (local + DAY)
  const found = [local - before, local - after].filter(time => toLocal(time, zone) === local)
  return found.length ? Math.min(...found) : local - before
}

/** « 14 h », « 14 h 30 », avec des espaces insécables : une heure n'est jamais coupée en fin de ligne. */
export const formatMinute = (minute: number) => `${Math.floor(minute / 60)}\u00A0h${minute % 60 ? `\u00A0${String(minute % 60).padStart(2, '0')}` : ''}`
export const formatTime = (time: number, zone: string) => formatMinute(getLocalMinute(time, zone))
/** « mardi 12 janvier » */
export const formatDay = (time: number, zone: string, language = 'fr-FR') =>
  new Intl.DateTimeFormat(language, { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' }).format(time)
/** « 12 janvier 2027 » : une date lointaine a besoin de son année. */
export const formatDate = (time: number, zone: string, language = 'fr-FR') =>
  new Intl.DateTimeFormat(language, { timeZone: zone, day: 'numeric', month: 'long', year: 'numeric' }).format(time)
/** « mardi 12 janvier à 14 h 30 » */
export const formatMoment = (time: number, zone: string) => `${formatDay(time, zone)} à ${formatTime(time, zone)}`
/** « America/Porto_Velho » devient « Porto Velho ». */
export const getZoneCity = (zone: string) => zone.split('/').at(-1)!.replaceAll('_', ' ')
