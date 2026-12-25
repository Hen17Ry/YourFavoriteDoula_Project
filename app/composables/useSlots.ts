import { formatDay, formatTime, getLocalDay } from '#shared/utils/zones'
import { normalizeTimeZone } from '#shared/utils/places'

/** Heures libres rangées par jour, à l'heure de la personne. */
export function groupSlots(slots: string[], zone: string, language: string) {
  const days = new Map<string, { id: string, name: string, weekday: string, date: string, slots: { value: string, label: string }[] }>()
  for (const value of slots) {
    const time = Date.parse(value)
    const id = getLocalDay(time, zone)
    if (!days.has(id)) {
      const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language, { timeZone: zone, ...options }).format(time)
      days.set(id, { id, name: formatDay(time, zone, language), weekday: part({ weekday: 'short' }).replace('.', ''), date: part({ day: 'numeric', month: 'short' }), slots: [] })
    }
    days.get(id)!.slots.push({ value, label: formatTime(time, zone) })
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
