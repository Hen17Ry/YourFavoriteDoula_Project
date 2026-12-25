/** Jeton d'un lien reçu par e-mail : lu une fois, retiré de l'adresse aussitôt, gardé en mémoire seulement. */
export function useLinkToken() {
  const token = ref('')
  const read = ref(false)
  // Le même onglet reçoit un autre lien : la page ne se recharge pas toute seule.
  const reload = () => window.location.reload()
  onBeforeUnmount(() => window.removeEventListener('hashchange', reload))
  onMounted(() => {
    window.addEventListener('hashchange', reload)
    const value = window.location.hash.slice(1)
    window.history.replaceState(window.history.state, '', window.location.pathname)
    if (/^[\w-]{43}$/.test(value)) token.value = value
    read.value = true
  })
  return { token, read }
}
