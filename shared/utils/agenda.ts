import { addDays, getLocalDay, getLocalMinute, getWeekday } from './zones'

/** Arrive dans les pages : pas de Zod ici. */
export const APPOINTMENT_MINUTES = 90
const MINUTE = 60_000
export const HOUR = 60 * MINUTE
/** Le lien visio existe pour le navigateur à partir de ce moment, jusqu'à la fin. */
export const JOIN_BEFORE = 15 * MINUTE
/** Jusque-là, la mère déplace ou annule seule. Ensuite, elle écrit à sa doula. */
export const FREE_CHANGE = 24 * HOUR
/** Règle « À VALIDER » : après ce nombre d'absences, la doula rouvre la réservation. */
export const MAX_ABSENCES = 2

interface Range { startsAt: Date | string, endsAt: Date | string }
const toTime = (value: Date | string) => new Date(value).getTime()
export const isJoinable = ({ startsAt, endsAt }: Range, now: number) => now >= toTime(startsAt) - JOIN_BEFORE && now < toTime(endsAt)
export const canChange = (startsAt: Date | string, now: number) => toTime(startsAt) - now >= FREE_CHANGE

/** Heures ouvrées écoulées : du lundi au vendredi, à l'horloge de la doula. */
export function getBusinessHours(from: number, to: number, zone: string): number {
  let minutes = 0
  const last = getLocalDay(to, zone)
  for (let day = getLocalDay(from, zone), i = 0; day <= last && i < 400; day = addDays(day, 1), i++) {
    if (getWeekday(day) > 5) continue
    minutes += (day === last ? getLocalMinute(to, zone) : 1440) - (day === getLocalDay(from, zone) ? getLocalMinute(from, zone) : 0)
  }
  return Math.floor(minutes / 60)
}
