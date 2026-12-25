/** Titre et icône d'onglet des maquettes. L'icône n'est pas encore sur le vrai site. */
export function useMaquette(titre: () => string) {
  const { t } = useI18n()
  useSeoMeta({ title: () => `${titre()} · ${t('home.title')}`, robots: 'noindex' })
  useHead({
    link: [
      { key: 'icone', rel: 'icon', type: 'image/svg+xml', href: '/logo/favicon-32.svg' },
      { key: 'icone-16', rel: 'icon', type: 'image/png', sizes: '16x16', href: '/logo/favicon-16.png' },
      { key: 'icone-32', rel: 'icon', type: 'image/png', sizes: '32x32', href: '/logo/favicon-32.png' },
      { key: 'icone-tactile', rel: 'apple-touch-icon', href: '/logo/icone-180.png' },
    ],
  })
}
