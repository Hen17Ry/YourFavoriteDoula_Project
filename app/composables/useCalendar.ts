import type { InjectionKey, Ref } from 'vue'
import type { InternalApi } from 'nitropack/types'

export type DoulaCalendar = InternalApi['/api/doula/calendar']['get']
/** Agenda de la doula, partagé par les fenêtres de « Mes disponibilités ». */
export const calendarKey: InjectionKey<{ calendar: Readonly<Ref<DoulaCalendar>>, refresh: () => Promise<void> }> = Symbol('agenda')
export const useCalendar = () => inject(calendarKey)!

/** Toutes les 15 minutes. Une heure à part, enregistrée autrement, reste dans la liste. */
export const listMinutes = (from: number, to: number, current: number) =>
  [...new Set([...Array.from({ length: (to - from) / 15 + 1 }, (_, i) => from + i * 15), current])].sort((a, b) => a - b)
