import type { InjectionKey, Ref } from 'vue'
import type { InternalApi } from 'nitropack/types'

export type Account = InternalApi['/api/account']['get']

interface AccountContext {
  account: Readonly<Ref<Account>>
  refresh: () => Promise<void>
  /** Un seul formulaire ouvert à la fois : une seule action principale à l'écran. */
  open: Ref<string | null>
  /** Redemande une preuve d'identité si la dernière a plus de dix minutes. */
  confirmIdentity: () => Promise<boolean>
  removed: Ref<boolean>
}
export const accountKey: InjectionKey<AccountContext> = Symbol('compte')
export const useAccount = () => inject(accountKey)!

/** Ligne ouverte d'une page faite de lignes : « Mon compte », disponibilités et appels de la doula. */
export const openRowKey: InjectionKey<Ref<string | null>> = Symbol('ligne ouverte')

/** Message de confirmation d'une fenêtre. Il s'efface quand autre chose s'ouvre. */
export function useStatusOf(open: Ref<string | null>) {
  const status = ref('')
  watch(open, (name) => {
    if (name) status.value = ''
  })
  return status
}
export const useStatus = () => useStatusOf(inject(openRowKey)!)

/** Garde une saisie ouverte ou fermée, et prévient avant de quitter la page avec des changements. */
export function useDraft<T extends Record<string, string>>(saved: () => T) {
  const { t } = useI18n()
  const draft = reactive({ ...saved() }) as T
  const changed = () => Object.entries(saved()).some(([key, value]) => draft[key] !== value)
  const reset = () => {
    Object.assign(draft, saved())
  }
  const warn = (event: BeforeUnloadEvent) => changed() && event.preventDefault()
  onMounted(() => window.addEventListener('beforeunload', warn))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))
  onBeforeRouteLeave(() => !changed() || window.confirm(t('account.leave')))
  return { draft, reset }
}
