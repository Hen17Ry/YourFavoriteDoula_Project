import contents from '~~/i18n/contenus/fr.json'
import type { ContentEntry } from '#shared/utils/content'

export type ContentKey = keyof typeof contents

export interface ContentTypes {
  doulaPortrait: { file: string, alt: string, width: number, height: number }
  doulaRole: { yes: string[], no: string[] }
  priceGroup: { amount: number, currency: string }
  priceSolo: { amount: number, currency: string }
  modules: { id: string, name: string, learn: string, take: string }[]
  callRetentionDays: number
  session: { name: string, text: string }[]
}
type Value<K extends ContentKey> = K extends keyof ContentTypes ? ContentTypes[K] : string

/** Un contenu à fournir ou à relire. `null` tant qu'il manque : l'écran doit alors s'en passer. */
export function getContent<K extends ContentKey>(key: K) {
  return contents[key] as ContentEntry<Value<K>>
}

/** Montant en centimes, écrit pour être lu : « 149 € ». */
export function formatPrice({ amount, currency }: { amount: number, currency: string }, language = 'fr-FR') {
  return new Intl.NumberFormat(language, { style: 'currency', currency, minimumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100)
}
