import { getEnv } from '../env'
import { useRedis } from '../redis'
import type { PaymentProvider } from './provider'
import { createSimulated } from './simulated'
import { createStripe } from './stripe'

let provider: PaymentProvider | undefined

/** Faux : les ventes sont fermées sur ce site. */
export const hasPayments = () => getEnv().PAYMENT_PROVIDER !== 'none'
/** Vrai argent. Faux avec le prestataire simulé et avec le bac à sable de Stripe : le bandeau « Mode test » s'affiche. */
export const isLivePayment = () => getEnv().PAYMENT_PROVIDER === 'stripe' && getEnv().REAL_PAYMENTS

/** Le prestataire de paiement choisi par PAYMENT_PROVIDER. Aucun autre fichier ne sait lequel c'est. */
export function usePayments(): PaymentProvider {
  const env = getEnv()
  if (env.PAYMENT_PROVIDER === 'none') throw new Error('Aucun prestataire de paiement')
  provider ??= env.PAYMENT_PROVIDER === 'stripe'
    ? createStripe({ secretKey: env.STRIPE_SECRET_KEY!, webhookSecret: env.STRIPE_WEBHOOK_SECRET!, isLive: env.REAL_PAYMENTS })
    : createSimulated(useRedis(), env)
  return provider
}
