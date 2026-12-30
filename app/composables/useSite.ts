/** Prix, adresse de contact et durée de conservation : la base, seule source. Base en panne : la page se passe d'eux. */
export function useSite() {
  // Sans `await` : la page s'affiche même si cette réponse tarde
  const { data } = useFetch('/api/site', { key: 'site' })
  return {
    /** Durée de l'appel découverte, choisie dans « Réglages ». */
    callMinutes: computed(() => data.value?.callMinutes ?? 20),
    contact: computed(() => data.value?.contactEmail ?? null),
    prices: computed(() => data.value?.prices ?? { group: null, solo: null }),
    /** Aucun lien vers une section vide. */
    hasArticles: computed(() => data.value?.hasArticles ?? false),
    hasDoulas: computed(() => data.value?.hasDoulas ?? false),
    retentionDays: computed(() => data.value?.retentionDays ?? null),
  }
}
