import { getEnv } from '../env'
import { useRedis } from '../redis'
import type { PaymentProvider } from './provider'
import { createSimulated } from './simulated'

let provider: PaymentProvider | undefined

/** Faux : les ventes sont fermées sur ce site. */
export const hasPayments = () => getEnv().PAYMENT_PROVIDER !== 'none'

/** Le prestataire de paiement. Étape 6B : Stripe s'ajoute ici, et nulle part ailleurs. */
export function usePayments(): PaymentProvider {
  if (!hasPayments()) throw new Error('Aucun prestataire de paiement')
  provider ??= createSimulated(useRedis(), getEnv())
  return provider
}
