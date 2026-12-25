import type { FetchError } from 'ofetch'

export type AuthProblem = 'invalid' | 'wrong' | 'expired' | 'blocked' | 'too-many' | 'login' | 'unavailable'
const KNOWN: AuthProblem[] = ['invalid', 'wrong', 'expired', 'blocked', 'too-many', 'login']

/** Envoie une étape de connexion et traduit le refus du serveur en un état d'écran. */
export function useAuthRequest() {
  const pending = ref(false)
  const problem = ref<AuthProblem | null>(null)
  const minutes = ref(1)

  async function send<T>(url: string, body: Record<string, unknown> = {}): Promise<T | null> {
    if (pending.value) return null
    pending.value = true
    problem.value = null
    try {
      return await $fetch<T>(url, { method: 'POST', body, retry: 0, timeout: 15_000 }) as T
    }
    catch (error) {
      const data = (error as FetchError<{ data?: { code?: AuthProblem, retryAfter?: number } }>).data?.data
      minutes.value = Math.max(1, Math.ceil((data?.retryAfter ?? 60) / 60))
      problem.value = data?.code && KNOWN.includes(data.code) ? data.code : 'unavailable'
      return null
    }
    finally {
      pending.value = false
    }
  }

  return { pending, problem, minutes, send }
}

/** Après un changement de session, la page suivante vient toujours du serveur. */
export const openPage = (path: string) => navigateTo(path, { external: true, replace: true })
