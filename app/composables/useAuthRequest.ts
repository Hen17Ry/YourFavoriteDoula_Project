import type { InjectionKey } from 'vue'
import type { FetchError } from 'ofetch'

export type AuthProblem = 'same' | 'consent' | 'invalid' | 'wrong' | 'expired' | 'blocked' | 'too-many' | 'login' | 'taken' | 'full' | 'unavailable' | AgendaProblem | AdminProblem | ContentProblem | RecordingProblem
/** Refus d'un rendez-vous ou d'un message : chaque écran a ses propres textes. */
export type AgendaProblem = 'late' | 'suspended' | 'absences' | 'closed' | 'paused' | 'date'
/** Refus propres à l'administration et au choix d'une doula : leurs textes sont dans « admin.problem ». */
export type AdminProblem = 'recorder' | 'other' | 'known' | 'changed' | 'order' | 'past' | 'offer' | 'doula' | 'capacity' | 'enrolled' | SaleProblem
/** Refus d'une vente : chaque écran a ses propres textes. */
export type SaleProblem = 'busy' | 'cohort-full' | 'paid' | 'too-high' | 'not-done' | 'address' | 'already'
/** Refus d'un enregistrement : leurs textes sont dans la salle d'appel. */
export type RecordingProblem = 'recording-alone' | 'recording-down' | 'recording-expired' | 'recording-off' | 'recording-refused'
/** Refus d'un contenu : leurs textes sont dans i18n/pages/editeur.fr.json. */
export type ContentProblem = 'not-approved' | 'incomplete' | 'draft' | 'new-reviewer' | 'medical' | 'photo' | 'needed' | 'author' | 'name' | 'reason'
/** Ce que le serveur ajoute à un refus : une autre doula libre, ou le numéro de la séance en conflit. */
export interface ProblemDetails { doula?: { id: string, firstName: string }, session?: number }
type AuthError = FetchError<{ data?: { code?: AuthProblem | 'recent-login', retryAfter?: number } & ProblemDetails }>
const KNOWN: AuthProblem[] = ['same', 'recorder', 'recording-alone', 'recording-down', 'recording-expired', 'recording-off', 'recording-refused', 'consent', 'invalid', 'wrong', 'expired', 'blocked', 'too-many', 'login', 'taken', 'full', 'other', 'known', 'changed', 'order', 'past', 'offer', 'doula', 'capacity', 'enrolled', 'busy', 'cohort-full', 'unavailable', 'paid', 'too-high', 'not-done', 'address', 'already', 'late', 'suspended', 'absences', 'closed', 'paused', 'date', 'not-approved', 'incomplete', 'draft', 'new-reviewer', 'medical', 'photo', 'needed', 'author', 'name', 'reason']

/** Fournie par « Mon compte » : redemande une preuve d'identité. Renvoie false si la personne renonce. */
export const recentCheckKey: InjectionKey<() => Promise<boolean>> = Symbol('vérification récente')

/** Envoie une demande et traduit le refus du serveur en un état d'écran. */
export function useAuthRequest(confirm?: () => Promise<boolean>) {
  const pending = ref(false)
  const problem = ref<AuthProblem | null>(null)
  const minutes = ref(1)
  const details = shallowRef<ProblemDetails>({})
  const confirmIdentity = confirm ?? inject(recentCheckKey, null)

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
      details.value = data ?? {}
      minutes.value = Math.max(1, Math.ceil((data?.retryAfter ?? 60) / 60))
      problem.value = data?.code && (KNOWN as string[]).includes(data.code) ? data.code as AuthProblem : (error as AuthError).statusCode === 404 ? 'expired' : 'unavailable'
      return null
    }
    finally {
      pending.value = false
    }
  }

  return { pending, problem, minutes, details, send }
}

/** Après un changement de session, la page suivante vient toujours du serveur. */
export const openPage = (path: string) => navigateTo(path, { external: true, replace: true })
