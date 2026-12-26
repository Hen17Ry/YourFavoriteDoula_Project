/**
 * Jeton d'un lien reçu par e-mail : lu une fois, retiré de l'adresse aussitôt, gardé en mémoire seulement. `keep` : gardé
 * aussi dans cet onglet, le temps d'aller sur la page de paiement et d'en revenir. Il disparaît avec l'onglet.
 */
export function useLinkToken(keep?: string) {
  const token = ref('')
  const read = ref(false)
  // Le même onglet reçoit un autre lien : la page ne se recharge pas toute seule.
  const reload = () => window.location.reload()
  onBeforeUnmount(() => window.removeEventListener('hashchange', reload))
  onMounted(() => {
    window.addEventListener('hashchange', reload)
    const value = window.location.hash.slice(1)
    window.history.replaceState(window.history.state, '', window.location.pathname + (keep ? window.location.search : ''))
    if (/^[\w-]{43}$/.test(value)) token.value = value
    if (keep) {
      // Un navigateur peut refuser ce rangement : la page marche quand même, sauf au retour du paiement
      try {
        if (token.value) sessionStorage.setItem(keep, token.value)
        else token.value = sessionStorage.getItem(keep) ?? ''
      }
      catch { /* rien à faire */ }
    }
    read.value = true
  })
  return { token, read }
}
