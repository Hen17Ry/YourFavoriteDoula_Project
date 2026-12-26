export interface MessageLine { id: string, text: string, at: string, mine: boolean, fromMother: boolean, edited: boolean, sendId: string | null, editableUntil: string | null }
interface Page { now: string, messages: MessageLine[], hasMore: boolean }
const PAUSE = 20_000

/**
 * Une conversation à l'écran. Elle se relit toutes les vingt secondes, seulement quand la page est visible, et dès le retour du
 * réseau. « Lu » part avec l'heure de la page affichée : un message arrivé depuis reste non lu.
 */
export function useThread<T extends Page>(first: T, { load, read, identify }: { load: (before?: string) => Promise<T>, read?: (asOf: string) => Promise<unknown>, identify: (page: T) => string | undefined }) {
  const thread = shallowRef(first)
  const messages = shallowRef(first.messages)
  const hasMore = ref(first.hasMore)
  const trouble = ref<'offline' | 'login' | 'gone' | null>(null)
  /** Augmente à chaque message reçu pendant la lecture. */
  const arrived = ref(0)
  let turn = 0, lastRead = ''

  function show(page: T) {
    const isSame = identify(page) === identify(thread.value)
    const known = new Set(messages.value.map(({ id }) => id))
    if (isSame && page.messages.some(({ id, mine }) => !mine && !known.has(id))) arrived.value++
    // Les pages plus anciennes déjà ouvertes restent, si elles touchent celle-ci
    const ids = new Set(page.messages.map(({ id }) => id)), from = page.messages[0]?.at ?? ''
    const touches = isSame && page.hasMore && page.messages.some(({ id }) => known.has(id))
    const older = touches ? messages.value.filter(({ id, at }) => !ids.has(id) && at <= from) : []
    if (!older.length) hasMore.value = page.hasMore
    messages.value = [...older, ...page.messages]
    thread.value = page
  }
  async function markRead() {
    // Le texte compte aussi : un message corrigé pendant la lecture est à marquer à nouveau
    const last = messages.value.filter(({ mine }) => !mine).map(({ id, text }) => id + text).join()
    if (!read || !last || last === lastRead || document.visibilityState === 'hidden') return
    await read(thread.value.now).then(() => lastRead = last, () => {})
  }
  async function refresh() {
    const mine = ++turn
    try {
      const page = await load()
      if (mine !== turn) return
      show(page)
      trouble.value = null
      await markRead()
    }
    catch (error) {
      if (mine !== turn) return
      const status = (error as { statusCode?: number }).statusCode
      trouble.value = status === 401 ? 'login' : status === 404 ? 'gone' : 'offline'
    }
  }
  async function showOlder() {
    const page = await load(messages.value[0]?.id).catch(() => null)
    if (!page) return trouble.value = 'offline'
    messages.value = [...page.messages, ...messages.value]
    hasMore.value = page.hasMore
  }

  const follow = () => document.visibilityState === 'visible' && refresh()
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    markRead()
    timer = setInterval(follow, PAUSE)
    document.addEventListener('visibilitychange', follow)
    window.addEventListener('online', follow)
  })
  onBeforeUnmount(() => {
    turn++
    clearInterval(timer)
    document.removeEventListener('visibilitychange', follow)
    window.removeEventListener('online', follow)
  })
  return { thread, messages, hasMore, trouble, arrived, refresh, showOlder }
}
