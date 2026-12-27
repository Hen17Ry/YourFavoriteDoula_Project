import type { InjectionKey, Ref } from 'vue'
import type { Landing } from '~~/server/utils/contents/published'

/** Montant en centimes, écrit pour être lu : « 149 € ». */
export function formatPrice({ amount, currency }: { amount: number, currency: string }, language = 'fr-FR') {
  return new Intl.NumberFormat(language, { style: 'currency', currency, minimumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100)
}
/** « 4 mars 2027 » */
export function formatLongDay(date: string | Date, language = 'fr-FR') {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))
}

/** Fournie par l'aperçu : la page d'accueil avec un brouillon dedans. */
export const previewLandingKey: InjectionKey<Ref<Landing | null>> = Symbol('aperçu')

/** Les contenus de la page d'accueil, publiés depuis l'administration. Une seule demande pour toutes les sections. */
export function useLanding(): Readonly<Ref<Landing | null | undefined>> {
  const preview = inject(previewLandingKey, null)
  if (preview) return preview
  const { data } = useFetch('/api/content/landing', { key: 'landing' })
  return data as Ref<Landing | null | undefined>
}
/** L'adresse d'une image publiée, dans la bonne largeur. Dans un aperçu, celle du fichier encore privé. */
export const getImage = (file: string, width: 480 | 960 | 1600) => file.startsWith('apercu:') ? getPreview(file.slice(7), width) : `/medias/${file}-${width}.webp`
export const getPreview = (file: string, width?: 480 | 960 | 1600) => `/api/files/preview?id=${file}${width ? `&width=${width}` : ''}`
