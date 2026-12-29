import { describe, expect, it } from 'vitest'
import { getTrialEnv } from '../../scripts/trial-env'

const env = { DATABASE_URL: 'postgresql://a:b@127.0.0.1:5433/site', REDIS_URL: 'redis://127.0.0.1:6380', FILES_DIR: 'fichiers', PAYMENT_PROVIDER: 'stripe', STRIPE_SECRET_KEY: 'x' }

describe('base d\'essai', () => {
  it('ne partage ni base, ni Redis, ni fichiers avec le développement', () => {
    expect(getTrialEnv(env)).toMatchObject({ DATABASE_URL: 'postgresql://a:b@127.0.0.1:5433/site_essai', REDIS_URL: 'redis://127.0.0.1:6380/2', FILES_DIR: 'fichiers-essai', PAYMENT_PROVIDER: 'simulated', STRIPE_SECRET_KEY: '' })
    expect(getTrialEnv(env, true)).toMatchObject({ DATABASE_URL: 'postgresql://a:b@127.0.0.1:5433/site_essai', PAYMENT_PROVIDER: 'stripe', STRIPE_SECRET_KEY: 'x' })
  })

  it('refuse un nom de base qui pourrait cacher une autre commande', () => {
    expect(() => getTrialEnv({ ...env, DATABASE_URL: 'postgresql://a:b@127.0.0.1/x%22;y' })).toThrow('Nom de base')
  })
})
