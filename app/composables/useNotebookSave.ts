import type { FetchError } from 'ofetch'

export type NoteState = 'idle' | 'waiting' | 'saving' | 'saved' | 'offline' | 'failed' | 'login' | 'held'
const PAUSE = 900, AGAIN = 10_000

/** Une petite demande survit à la fermeture de la page. Les navigateurs refusent les grosses. */
export const sendDraft = <T>(url: string, body: Record<string, unknown>) =>
  $fetch<T>(url, { method: 'PUT', body, retry: 0, timeout: 15_000, keepalive: JSON.stringify(body).length < 15_000 }) as Promise<T>

/**
 * Enregistre pendant qu'elle écrit. `save` envoie un élément et répond « held » quand elle doit choisir : il reste alors en
 * attente, sans repartir tout seul. L'état affiché dit la vérité : « enregistré » seulement après la réponse du serveur.
 * Rien n'est gardé sur l'appareil.
 */
export function useNotebookSave(save: (key: string) => Promise<'done' | 'held'>) {
  const { t } = useI18n()
  const waiting = new Set<string>(), held = reactive(new Set<string>())
  const state = ref<NoteState>('idle')
  let timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> | null = null, current = ''
  let isDropped = false
  const isClean = () => isDropped || (!waiting.size && !held.size && !running)

  async function loop() {
    while (waiting.size) {
      const key = current = waiting.values().next().value!
      waiting.delete(key)
      state.value = 'saving'
      try {
        if (await save(key) === 'held') {
          held.add(key)
          waiting.delete(key)
        }
      }
      catch (error) {
        waiting.add(key)
        const status = (error as FetchError).statusCode
        state.value = status === 401 ? 'login' : status ? 'failed' : 'offline'
        clearTimeout(timer)
        if (state.value !== 'login') timer = setTimeout(run, status === 429 ? 6 * AGAIN : AGAIN)
        return
      }
    }
    state.value = held.size ? 'held' : 'saved'
  }
  function run(): Promise<void> {
    clearTimeout(timer)
    return running ??= loop().finally(() => {
      running = null
      current = ''
    })
  }
  function touch(key: string) {
    if (isDropped || held.has(key)) return
    waiting.add(key)
    if (state.value === 'offline' || state.value === 'failed' || state.value === 'login') return
    state.value = running && current !== key ? 'saving' : 'waiting'
    clearTimeout(timer)
    timer = setTimeout(run, PAUSE)
  }
  /** Tout de suite, sans attendre la fin de la phrase. */
  async function flush(): Promise<boolean> {
    if (waiting.size || running) await run()
    if (waiting.size && state.value === 'saving') await run()
    return isClean()
  }
  function release(key: string, again: boolean) {
    held.delete(key)
    if (again) waiting.add(key)
    return again ? run() : void (state.value = held.size ? 'held' : 'saved')
  }

  /** Elle vient de tout supprimer : il n'y a plus rien à enregistrer, ni à lui demander. */
  function drop() {
    isDropped = true
    waiting.clear()
    held.clear()
  }

  const warn = (event: BeforeUnloadEvent) => !isClean() && event.preventDefault()
  /** Le réseau revient parfois pendant qu'un envoi échoue : on attend sa fin, puis on repart aussitôt. */
  async function online() {
    await running
    if (waiting.size) void run()
  }
  const hide = () => document.visibilityState === 'hidden' && waiting.size && void run()
  onMounted(() => {
    window.addEventListener('beforeunload', warn)
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', hide)
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    window.removeEventListener('beforeunload', warn)
    window.removeEventListener('online', online)
    document.removeEventListener('visibilitychange', hide)
  })
  onBeforeRouteLeave(async () => isDropped || await flush() || window.confirm(t('account.leave')))
  return { state, held, touch, flush, retry: run, release, drop }
}
