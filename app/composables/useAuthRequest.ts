import type { InjectionKey } from 'vue'
import type { FetchError } from 'ofetch'

export type AuthProblem = 'same' | 'consent' | 'invalid' | 'wrong' | 'expired' | 'blocked' | 'too-many' | 'login' | 'taken' | 'full' | 'unavailable'
type AuthError = FetchError<{ data?: { code?: AuthProblem | 'recent-login', retryAfter?: number } }>
const KNOWN: AuthProblem[] = ['same', 'consent', 'invalid', 'wrong', 'expired', 'blocked', 'too-many', 'login', 'taken', 'full']

/** Fournie par « Mon compte » : redemande une preuve d'identité. Renvoie false si la personne renonce. */
export const recentCheckKey: InjectionKey<() => Promise<boolean>> = Symbol('vérification récente')

/** Envoie une demande et traduit le refus du serveur en un état d'écran. */
export function useAuthRequest() {
  const pending = ref(false)
  const problem = ref<AuthProblem | null>(null)
  const minutes = ref(1)
  const confirmIdentity = inject(recentCheckKey, null)

  async function send<T>(url: string, body: Record<string, unknown> = {}, method: 'POST' | 'PUT' | 'DELETE' = 'POST'): Promise<T | null> {
    if (pending.value) return null
    pending.value = true
    problem.value = null
    const request = () => $fetch<T>(url, { method, body, retry: 0, timeout: 15_000 }) as Promise<T>
    try {
      return await request().catch(async (error: AuthError) => {
        // Vérification trop ancienne : on la refait, puis la même demande repart avec la même saisie.
        if (error.data?.data?.code !== 'recent-login' || !confirmIdentity) throw error
        return await confirmIdentity() ? request() : null
      })
    }
    catch (error) {
      const data = (error as AuthError).data?.data
      minutes.value = Math.max(1, Math.ceil((data?.retryAfter ?? 60) / 60))
      problem.value = data?.code && (KNOWN as string[]).includes(data.code) ? data.code as AuthProblem : 'unavailable'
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
