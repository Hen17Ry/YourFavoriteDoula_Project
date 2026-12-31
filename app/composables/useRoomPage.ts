import { getRoomTimes } from '#shared/utils/rooms'

/** Ce que la page d'appel sait, dates en texte comme elles arrivent. */
export interface RoomView {
  now: string
  timezone: string
  kind: 'call' | 'appointment' | 'session'
  position: number | null
  startsAt: string
  endsAt: string
  state: 'early' | 'open' | 'over' | 'cancelled' | 'phone'
  isReady: boolean
  doula: string
  guests: string[]
  out: { identity: string, firstName: string }[]
  after: string | null
  backupUrl: string | null
  questions: { id: string, text: string, isShared: boolean, isDone: boolean }[]
  shared: { id: string, text: string, firstName: string, isDone: boolean }[]
  accepted: boolean
  /** Null : rien à montrer. */
  recording: { state: 'idle' | 'asked' | 'refused' | 'running', days: number, isMade: boolean } | null
}

/** L'heure du serveur, qui avance : un téléphone mal réglé n'ouvre pas la salle plus tôt. Relue quand la salle ouvre ou ferme. */
export function useRoomClock(view: Ref<RoomView>, refresh: () => Promise<unknown>) {
  const now = ref(Date.parse(view.value.now))
  let offset = 0
  const sync = () => {
    offset = Date.parse(view.value.now) - Date.now()
    now.value = Date.parse(view.value.now)
  }
  watch(() => view.value.now, sync)
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    sync()
    timer = setInterval(() => {
      now.value = Date.now() + offset
      const { opensAt, closesAt } = getRoomTimes(view.value), read = Date.parse(view.value.now)
      if ([opensAt, closesAt].some(edge => edge > read && edge <= now.value)) void refresh()
    }, 1000)
  })
  onBeforeUnmount(() => clearInterval(timer))
  return now
}
