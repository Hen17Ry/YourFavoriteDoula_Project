import { describe, expect, it } from 'vitest'
import { assertSeedAllowed } from '../../prisma/seed-data'
import { getTestDatabaseUrl, getTestRedisUrl } from '../db/database'

const url = (host: string, name: string) => `postgresql://user:motdepasse@${host}:5433/${name}`

describe('getTestDatabaseUrl', () => {
  it('accepte seulement une base dont le nom finit par _test', () => {
    const valid = url('127.0.0.1', 'app_test')
    expect(getTestDatabaseUrl({ TEST_DATABASE_URL: valid })).toBe(valid)
    expect(() => getTestDatabaseUrl({ TEST_DATABASE_URL: url('127.0.0.1', 'app') })).toThrow(/_test/)
    expect(() => getTestDatabaseUrl({ TEST_DATABASE_URL: `${url('127.0.0.1', 'app')}?x=_test` })).toThrow(/_test/)
    expect(() => getTestDatabaseUrl({ DATABASE_URL: valid })).toThrow(/TEST_DATABASE_URL/)
  })
})

describe('getTestRedisUrl', () => {
  it('refuse la base numéro 0, celle du développement', () => {
    const valid = 'redis://127.0.0.1:6380/1'
    expect(getTestRedisUrl({ TEST_REDIS_URL: valid })).toBe(valid)
    for (const bad of ['redis://127.0.0.1:6380', 'redis://127.0.0.1:6380/', 'redis://127.0.0.1:6380/0']) {
      expect(() => getTestRedisUrl({ TEST_REDIS_URL: bad })).toThrow(/différent de 0/)
    }
    expect(() => getTestRedisUrl({ TEST_REDIS_URL: valid, REDIS_URL: valid })).toThrow()
    expect(() => getTestRedisUrl({ REDIS_URL: valid })).toThrow(/TEST_REDIS_URL/)
  })
})

describe('assertSeedAllowed', () => {
  it('refuse la production, une base distante ou une adresse manquante', () => {
    const local = url('127.0.0.1', 'app')
    expect(assertSeedAllowed({ DATABASE_URL: local })).toBe(local)
    expect(() => assertSeedAllowed({ DATABASE_URL: local, NODE_ENV: 'production' })).toThrow(/production/)
    expect(() => assertSeedAllowed({ DATABASE_URL: url('db.example.com', 'app') })).toThrow(/cette machine/)
    expect(() => assertSeedAllowed({})).toThrow(/DATABASE_URL/)
  })
})
