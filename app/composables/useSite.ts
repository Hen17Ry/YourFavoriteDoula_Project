/** Prix, adresse de contact et durée de conservation : la base, seule source. Base en panne : la page se passe d'eux. */
export function useSite() {
  // Sans `await` : la page s'affiche même si cette réponse tarde
  const { data } = useFetch('/api/site', { key: 'site' })
  return {
    contact: computed(() => data.value?.contactEmail ?? null),
    prices: computed(() => data.value?.prices ?? { group: null, solo: null }),
    retentionDays: computed(() => data.value?.retentionDays ?? null),
  }
}
