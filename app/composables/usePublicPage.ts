/** Titre, description, adresse canonique et image de partage d'une page publique. */
export function usePublicPage({ title, description }: { title: () => string, description: () => string }) {
  const { t } = useI18n()
  const path = useRoute().path.replace(/(.)\/+$/, '$1')
  // Le serveur seul connaît l'adresse publique du site. L'adresse canonique ne reprend jamais les paramètres.
  const site = useState('site-url', () => useRequestEvent()?.context.siteUrl ?? '')
  const url = site.value + path
  useSeoMeta({
    title,
    description,
    ogTitle: title,
    ogDescription: description,
    ogType: 'website',
    ogSiteName: () => t('home.title'),
    ogLocale: 'fr_FR',
    ogUrl: url,
    ogImage: `${site.value}/partage.jpg`,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageAlt: () => t('home.shareAlt'),
    twitterCard: 'summary_large_image',
  })
  useHead({ link: [{ rel: 'canonical', href: url }] })
}
