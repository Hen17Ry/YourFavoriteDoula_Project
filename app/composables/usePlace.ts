import type { Format, ModuleSlug } from '#shared/utils/program'

interface Place { slug: ModuleSlug, kind: Format, position: number, at: number }
const PREFIX = 'place:'
const RETRY = 20_000

/**
 * Garde l'endroit où elle s'est arrêtée. Chaque position est d'abord écrite sur l'appareil, puis envoyée. Connexion coupée : elle
 * repart dès le retour du réseau, avec son âge. Le serveur garde la plus récente, même si un autre appareil a avancé entre-temps.
 */
export function usePlace(slug: ModuleSlug, owner: string, enabled: boolean) {
  // Un téléphone partagé : la place d'une personne ne part jamais sur le compte d'une autre
  const key = (kind: Format) => `${PREFIX}${owner}:${slug}:${kind}`
  const read = (kind: Format): Place | null => {
    try {
      return JSON.parse(sessionStorage.getItem(key(kind)) ?? 'null') as Place | null
    }
    catch {
      return null
    }
  }

  async function push(kind: Format, keepalive = false) {
    const place = read(kind)
    if (!place) return
    try {
      await $fetch('/api/mother/program/progress', { method: 'PUT', keepalive, retry: 0, timeout: 10_000, body: { slug, kind, position: place.position, age: Math.min(Math.max(0, Date.now() - place.at), 6 * 24 * 60 * 60_000) } })
    }
    catch (error) {
      // Refusée par le serveur : inutile d'insister. Sinon, elle attend le réseau.
      const status = (error as { statusCode?: number }).statusCode
      if (!status || status >= 500 || status === 429 || status === 401) return
    }
    if (read(kind)?.at === place.at) sessionStorage.removeItem(key(kind))
  }

  function save(kind: Format, position: number, options: { keepalive?: boolean } = {}) {
    if (!enabled) return
    try {
      sessionStorage.setItem(key(kind), JSON.stringify({ slug, kind, position: Math.max(0, Math.floor(position)), at: Date.now() } satisfies Place))
    }
    catch { /* Stockage refusé : la position part quand même, sans filet */ }
    return push(kind, options.keepalive)
  }

  /** Une position pas encore arrivée au serveur est plus récente que la sienne. */
  const getWaiting = (kind: Format) => enabled ? read(kind)?.position ?? null : null

  const pushAll = () => (['video', 'audio', 'text'] as const).forEach(kind => push(kind))
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    if (!enabled) return
    pushAll()
    window.addEventListener('online', pushAll)
    timer = setInterval(pushAll, RETRY)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('online', pushAll)
    clearInterval(timer)
  })
  return { save, getWaiting }
}
