import { describe, expect, it } from 'vitest'
import { parseEnv } from '../../server/utils/env'

const key = (fill: number) => Buffer.alloc(32, fill).toString('base64')
const valid = {
  DATABASE_URL: 'postgresql://user:motdepasse@127.0.0.1:5433/base',
  REDIS_URL: 'redis://127.0.0.1:6380',
  APP_URL: 'https://exemple.fr',
  TRUSTED_PROXIES: '127.0.0.1',
  MAIL_URL: 'smtp://127.0.0.1:1025',
  MAIL_FROM: 'YourFavoriteDoula <bonjour@example.com>',
  AUTH_KEY: key(1),
  TOTP_KEY: key(2),
  MESSAGE_KEY: key(3),
}

describe('parseEnv', () => {
  it('accepte une configuration complète', () => {
    expect(parseEnv(valid)).toEqual({ ...valid, TRUSTED_PROXIES: ['127.0.0.1'], FILES_DIR: 'fichiers', PAYMENT_PROVIDER: 'none', MEDIA_PROVIDER: 'none', REAL_PAYMENTS: false, isLocal: false, MAIL_PROVIDER: 'smtp', RESEND_FROM: 'YourFavoriteDoula <bonjour@envoi.yourfavouritedoula.com>', MAIL_DAILY_LIMIT: 100, MAIL_MONTHLY_LIMIT: 3000, LIVEKIT_URL: 'http://127.0.0.1:7880', LIVEKIT_PUBLIC_URL: 'ws://127.0.0.1:7880' })
    expect(parseEnv({ ...valid, TRUSTED_PROXIES: '127.0.0.1, ::1' }).TRUSTED_PROXIES).toEqual(['127.0.0.1', '::1'])
  })

  it('un vrai site sans proxy déclaré ne démarre pas : toutes les visiteuses partageraient les mêmes limites', () => {
    for (const TRUSTED_PROXIES of ['', ' , ', undefined]) expect(() => parseEnv({ ...valid, TRUSTED_PROXIES }), String(TRUSTED_PROXIES)).toThrow('TRUSTED_PROXIES')
    expect(parseEnv({ ...valid, APP_URL: 'http://localhost:3000', TRUSTED_PROXIES: '' }).TRUSTED_PROXIES).toEqual([])
  })

  it('le site d\'essai en ligne accepte le bac à sable, jamais de l\'argent réel ; son adresse et son réglage vont ensemble', () => {
    const at = (kind: string) => ['rk', kind, 'fausse000000'].join('_')
    const trial = { ...valid, APP_URL: 'https://essai.exemple.fr', SITE_STAGE: 'essai', PAYMENT_PROVIDER: 'stripe', STRIPE_SECRET_KEY: at('test'), STRIPE_WEBHOOK_SECRET: ['whsec', 'fausse000000'].join('_') }
    expect(parseEnv(trial)).toMatchObject({ PAYMENT_PROVIDER: 'stripe', isLocal: false })
    expect(() => parseEnv({ ...trial, SITE_STAGE: '' })).toThrow('SITE_STAGE')
    expect(() => parseEnv({ ...trial, APP_URL: 'https://exemple.fr' })).toThrow('SITE_STAGE')
    expect(() => parseEnv({ ...trial, APP_URL: 'https://exemple.fr', SITE_STAGE: '' })).toThrow('PAYMENT_PROVIDER')
    expect(() => parseEnv({ ...trial, STRIPE_SECRET_KEY: at('live'), REAL_PAYMENTS: 'oui' })).toThrow('REAL_PAYMENTS')
    expect(() => parseEnv({ ...trial, PAYMENT_PROVIDER: 'simulated' })).toThrow('PAYMENT_PROVIDER')
  })

  it('Bunny et Resend ne démarrent qu\'avec toutes leurs clés', () => {
    const bunny = { BUNNY_LIBRARY: '12345', BUNNY_API_KEY: 'a'.repeat(30), BUNNY_HOST: 'vz-essai.b-cdn.net', BUNNY_TOKEN_KEY: 'b'.repeat(30) }
    expect(parseEnv({ ...valid, ...bunny, MEDIA_PROVIDER: 'bunny' }).MEDIA_PROVIDER).toBe('bunny')
    expect(parseEnv({ ...valid, MEDIA_PROVIDER: '' }).MEDIA_PROVIDER).toBe('none')
    for (const name of Object.keys(bunny)) expect(() => parseEnv({ ...valid, ...bunny, MEDIA_PROVIDER: 'bunny', [name]: '' }), name).toThrow(name)
    expect(() => parseEnv({ ...valid, ...bunny, MEDIA_PROVIDER: 'bunny', BUNNY_HOST: 'exemple.fr' })).toThrow('BUNNY_HOST')
    expect(() => parseEnv({ ...valid, MAIL_PROVIDER: 'resend', RESEND_API_KEY: ['re', 'fausse000000'].join('_') })).toThrow('RESEND_WEBHOOK_SECRET')
  })

  it('le paiement simulé n\'existe que sur cette machine, même demandé exprès', () => {
    for (const url of ['http://localhost:3000', 'https://localhost:3443', 'http://127.0.0.1:3000']) expect(parseEnv({ ...valid, APP_URL: url }).PAYMENT_PROVIDER, url).toBe('simulated')
    for (const url of ['https://exemple.fr', 'https://localhost.exemple.fr', 'https://127.0.0.1.exemple.fr']) {
      expect(parseEnv({ ...valid, APP_URL: url }).PAYMENT_PROVIDER, url).toBe('none')
      expect(() => parseEnv({ ...valid, APP_URL: url, PAYMENT_PROVIDER: 'simulated' }), url).toThrow('PAYMENT_PROVIDER : format invalide')
    }
  })

  it('Stripe : clés demandées, et une vraie clé refusée tant que les paiements réels ne sont pas activés', () => {
    const at = (kind: string) => ['rk', kind, 'fausse000000'].join('_'), local = { ...valid, APP_URL: 'https://localhost:3443' }
    const keys = { PAYMENT_PROVIDER: 'stripe', STRIPE_SECRET_KEY: at('test'), STRIPE_WEBHOOK_SECRET: ['whsec', 'fausse000000'].join('_') }
    expect(parseEnv({ ...local, ...keys })).toMatchObject({ PAYMENT_PROVIDER: 'stripe', REAL_PAYMENTS: false })
    expect(parseEnv({ ...local, STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', REAL_PAYMENTS: '' }).PAYMENT_PROVIDER, 'lignes vides').toBe('simulated')
    for (const name of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'] as const) expect(() => parseEnv({ ...local, ...keys, [name]: '' }), name).toThrow(name)
    // Même sans choisir Stripe, une vraie clé seule arrête tout
    for (const more of [{}, { REAL_PAYMENTS: 'non' }, { PAYMENT_PROVIDER: 'simulated' }]) expect(() => parseEnv({ ...local, ...keys, STRIPE_SECRET_KEY: at('live'), ...more })).toThrow('REAL_PAYMENTS')
    expect(() => parseEnv({ ...local, ...keys, REAL_PAYMENTS: 'oui' }), 'clé de test, paiements réels').toThrow('REAL_PAYMENTS')
    expect(() => parseEnv({ ...valid, ...keys }), 'bac à sable sur un vrai site').toThrow('PAYMENT_PROVIDER')
    expect(parseEnv({ ...valid, ...keys, STRIPE_SECRET_KEY: at('live'), REAL_PAYMENTS: 'oui' })).toMatchObject({ PAYMENT_PROVIDER: 'stripe', REAL_PAYMENTS: true })
    // Le message d'erreur ne répète jamais la clé
    try {
      parseEnv({ ...local, ...keys, STRIPE_SECRET_KEY: at('live') })
    }
    catch (error) {
      expect(String(error)).not.toContain('fausse')
    }
  })

  it('Resend : jamais choisi tout seul, et jamais sans sa clé', () => {
    const RESEND_API_KEY = ['re', 'fausse000000'].join('_'), RESEND_WEBHOOK_SECRET = ['whsec', 'fausse0000000000'].join('_')
    expect(parseEnv({ ...valid, RESEND_API_KEY }).MAIL_PROVIDER).toBe('smtp')
    expect(parseEnv({ ...valid, RESEND_API_KEY, RESEND_WEBHOOK_SECRET, MAIL_PROVIDER: 'resend', MAIL_DAILY_LIMIT: '0' })).toMatchObject({ MAIL_PROVIDER: 'resend', MAIL_DAILY_LIMIT: 0 })
    expect(() => parseEnv({ ...valid, MAIL_PROVIDER: 'resend' })).toThrow('RESEND_API_KEY')
  })

  it('appels vidéo : les deux clés ensemble, et une connexion chiffrée hors de cette machine', () => {
    const keys = { LIVEKIT_API_KEY: 'cle_fausse', LIVEKIT_API_SECRET: 's'.repeat(40) }
    expect(parseEnv({ ...valid, APP_URL: 'https://localhost:3443', ...keys }).LIVEKIT_PUBLIC_URL).toBe('ws://127.0.0.1:7880')
    expect(() => parseEnv({ ...valid, ...keys })).toThrow('LIVEKIT_PUBLIC_URL')
    expect(parseEnv({ ...valid, ...keys, LIVEKIT_PUBLIC_URL: 'wss://appels.exemple.fr/' }).LIVEKIT_PUBLIC_URL).toBe('wss://appels.exemple.fr')
    for (const name of ['LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']) expect(() => parseEnv({ ...valid, ...keys, LIVEKIT_PUBLIC_URL: 'wss://a.fr', [name]: '' }), name).toThrow('LIVEKIT_API_SECRET')
    try {
      parseEnv({ ...valid, ...keys, LIVEKIT_API_SECRET: 'tropcourt' })
    }
    catch (error) {
      expect(String(error)).not.toContain('tropcourt')
    }
  })

  it('les médias locaux n\'existent que sur cette machine, même demandés exprès', () => {
    expect(parseEnv({ ...valid, APP_URL: 'https://localhost:3443' }).MEDIA_PROVIDER).toBe('local')
    for (const url of ['https://exemple.fr', 'https://localhost.exemple.fr']) {
      expect(parseEnv({ ...valid, APP_URL: url }).MEDIA_PROVIDER, url).toBe('none')
      expect(() => parseEnv({ ...valid, APP_URL: url, MEDIA_PROVIDER: 'local' }), url).toThrow('MEDIA_PROVIDER : format invalide')
    }
  })

  it('nomme chaque variable manquante', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL : manquante[\s\S]*REDIS_URL : manquante[\s\S]*AUTH_KEY : manquante/)
  })

  it('signale un format invalide sans afficher la valeur', () => {
    const parse = () => parseEnv({ ...valid, DATABASE_URL: 'mysql://user:motdepasse@hote/base' })

    expect(parse).toThrow(/DATABASE_URL : format invalide/)
    expect(parse).not.toThrow(/motdepasse/)
  })

  it.each([
    ['APP_URL', 'http://exemple.fr'],
    ['APP_URL', 'http://127.0.0.1.exemple.fr'],
    ['AUTH_KEY', 'trop-courte'],
    ['AUTH_KEY', Buffer.alloc(16).toString('base64')],
    ['TOTP_KEY', valid.AUTH_KEY],
    ['MESSAGE_KEY', 'trop-courte'],
    ['MESSAGE_KEY', valid.AUTH_KEY],
    ['MESSAGE_KEY', valid.TOTP_KEY],
    ['MESSAGE_KEY_OLD', valid.MESSAGE_KEY],
    ['MESSAGE_KEY_OLD', 'trop-courte'],
    ['PUSH_KEY', 'trop-courte'],
    ['PUSH_KEY', valid.MESSAGE_KEY],
    ['TRUSTED_PROXIES', 'caddy'],
    ['FILES_DIR', 'public/fichiers'],
    ['PAYMENT_PROVIDER', 'simulated'],
    ['PAYMENT_PROVIDER', 'stripe'],
  ])('refuse %s = %s', (name, value) => {
    expect(() => parseEnv({ ...valid, [name]: value })).toThrow(`${name} : format invalide`)
  })
})
