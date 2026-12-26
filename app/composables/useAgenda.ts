import { buildCalendar } from '#shared/utils/calls'
import { JOIN_BEFORE } from '#shared/utils/agenda'

interface Moment { startsAt: string, endsAt: string }

/**
 * L'heure du serveur, qui avance. Le lien visio n'est pas dans la page avant l'heure : au moment où il apparaît, puis où il
 * disparaît, la page est relue. Un téléphone mal réglé ne change donc rien.
 */
export function useAgendaClock(served: () => string, moments: () => Moment[], refresh: () => Promise<unknown>) {
  const now = ref(Date.parse(served()))
  let offset = 0, busy = false
  let timer: ReturnType<typeof setInterval> | undefined
  const sync = () => {
    offset = Date.parse(served()) - Date.now()
    now.value = Date.parse(served())
  }
  async function tick() {
    if (busy || document.visibilityState === 'hidden') return
    now.value = Date.now() + offset
    const last = Date.parse(served())
    if (!moments().some(({ startsAt, endsAt }) => [Date.parse(startsAt) - JOIN_BEFORE, Date.parse(startsAt), Date.parse(endsAt)].some(edge => edge > last && edge <= now.value))) return
    busy = true
    await refresh()
    busy = false
  }
  watch(served, sync)
  onMounted(() => {
    sync()
    timer = setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', tick)
  })
  return now
}

/** Un fichier pour le calendrier du téléphone. Le titre est neutre : quelqu'un d'autre peut le lire. */
export function downloadEvent(file: { id: string, moves: number, title: string, description: string } & Moment) {
  const text = buildCalendar({ uid: file.id, startsAt: new Date(file.startsAt), endsAt: new Date(file.endsAt), title: file.title, description: file.description, sequence: file.moves })
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: 'rendez-vous.ics' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
