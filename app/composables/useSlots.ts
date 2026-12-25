import { formatDay, formatTime, getLocalDay, getLocalMinute } from '#shared/utils/zones'
import { normalizeTimeZone } from '#shared/utils/places'

export const PERIODS = ['morning', 'afternoon', 'evening', 'night'] as const
/** « 3 h » se lit parfois 15 h : le moment de la journée est toujours écrit. */
const getPeriod = (minute: number) => minute < 360 ? 'night' : minute < 720 ? 'morning' : minute < 1080 ? 'afternoon' : 'evening'

/** Heures libres rangées par jour, à l'heure de la personne. */
export function groupSlots(slots: string[], zone: string, language: string) {
  const days = new Map<string, { id: string, name: string, weekday: string, date: string, slots: { value: string, label: string, period: typeof PERIODS[number] }[] }>()
  for (const value of slots) {
    const time = Date.parse(value)
    const id = getLocalDay(time, zone)
    if (!days.has(id)) {
      const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language, { timeZone: zone, ...options }).format(time)
      days.set(id, { id, name: formatDay(time, zone, language), weekday: part({ weekday: 'short' }).replace('.', ''), date: part({ day: 'numeric', month: 'short' }), slots: [] })
    }
    days.get(id)!.slots.push({ value, label: formatTime(time, zone), period: getPeriod(getLocalMinute(time, zone)) })
  }
  for (const { slots: list } of days.values()) {
    for (const slot of list) {
      // La nuit où l'horloge recule, la même heure existe deux fois : le décalage les distingue
      if (list.filter(other => other.label === slot.label).length > 1) {
        const offset = new Intl.DateTimeFormat(language, { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(Date.parse(slot.value)).find(part => part.type === 'timeZoneName')!.value
        slot.label += ` (${offset})`
      }
    }
  }
  return [...days.values()]
}

/** Fuseau de cet appareil. */
export const getBrowserZone = () => normalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? 'Europe/Paris'
