type Env = Record<string, string | undefined>

/** Les réglages d'essai : une autre base, un autre Redis, un autre dossier de fichiers. Jamais ceux du développement. */
export function getTrialEnv(env: Env, keepsStripe = false) {
  const base = new URL(env.DATABASE_URL!), redis = new URL(env.REDIS_URL!)
  base.pathname += '_essai'
  if (!/^\/[a-z_]+_essai$/.test(base.pathname)) throw new Error('Nom de base inattendu')
  redis.pathname = '/2'
  return {
    ...env, DATABASE_URL: base.href, REDIS_URL: redis.href, FILES_DIR: 'fichiers-essai',
    // Des adresses inventées : rien ne doit partir pour de vrai
    MAIL_PROVIDER: 'smtp', RESEND_API_KEY: '',
    ...(keepsStripe ? {} : { PAYMENT_PROVIDER: 'simulated', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', REAL_PAYMENTS: '' }),
  }
}
