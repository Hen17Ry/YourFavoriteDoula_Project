import { describe, expect, it } from 'vitest'
import { parseEnv } from '../../server/utils/env'

const key = (fill: number) => Buffer.alloc(32, fill).toString('base64')
const valid = {
  DATABASE_URL: 'postgresql://user:motdepasse@127.0.0.1:5433/base',
  REDIS_URL: 'redis://127.0.0.1:6380',
  APP_URL: 'https://exemple.fr',
  MAIL_URL: 'smtp://127.0.0.1:1025',
  MAIL_FROM: 'YourFavoriteDoula <bonjour@example.com>',
  AUTH_KEY: key(1),
  TOTP_KEY: key(2),
}

describe('parseEnv', () => {
  it('accepte une configuration complète', () => {
    expect(parseEnv(valid)).toEqual({ ...valid, TRUSTED_PROXIES: [] })
    expect(parseEnv({ ...valid, TRUSTED_PROXIES: '127.0.0.1, ::1' }).TRUSTED_PROXIES).toEqual(['127.0.0.1', '::1'])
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
    ['TRUSTED_PROXIES', 'caddy'],
  ])('refuse %s = %s', (name, value) => {
    expect(() => parseEnv({ ...valid, [name]: value })).toThrow(`${name} : format invalide`)
  })
})
