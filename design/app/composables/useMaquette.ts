/** Titre des maquettes, jamais proposées aux moteurs de recherche. */
export function useMaquette(titre: () => string) {
  const { t } = useI18n()
  useSeoMeta({ title: () => `${titre()} · ${t('home.title')}`, robots: 'noindex' })
}
