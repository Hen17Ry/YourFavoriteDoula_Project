/** Adresse de contact et durée de conservation : les réglages de l'administrateur, à défaut les contenus du site. */
export function useSite() {
  // Sans `await` : la page s'affiche même si cette réponse tarde
  const { data } = useFetch('/api/site', { key: 'site' })
  return {
    contact: computed(() => data.value?.contactEmail ?? getContent('contactEmail').value),
    retentionDays: computed(() => data.value?.retentionDays ?? null),
  }
}
