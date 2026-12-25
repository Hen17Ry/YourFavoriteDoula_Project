import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { changeRole, deleteAccount } from '../../server/utils/accounts'
import { sha256 } from '../../server/utils/crypto'
import { hitLimit, LIMITS } from '../../server/utils/rate-limit'
import type { Session } from '../../server/utils/sessions'
import { closeAllSessions, closeSession, createSession, readSession } from '../../server/utils/sessions'
import { createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const HOUR = 60 * 60_000
const DAY = 24 * HOUR
const open = (role: Session['role'] = 'MOTHER', stage: Session['stage'] = 'full', userId: string = randomUUID()) =>
  createSession(redis, { userId, role, stage })
const key = (token: string) => `session:${sha256(token)}`

describe('sessions', () => {
  it.each([
    ['MOTHER', 'full', 30 * DAY, 90 * DAY],
    ['DOULA', 'full', HOUR, 12 * HOUR],
    ['ADMIN', 'full', HOUR, 12 * HOUR],
    ['DOULA', 'setup', HOUR / 4, HOUR / 4],
    ['MOTHER', 'verify', HOUR / 4, HOUR / 4],
  ] as const)('%s, %s : inactivité et durée totale', async (role, stage, idle, total) => {
    const { token, maxAge } = await open(role, stage)
    const session = (await readSession(redis, token))!
    expect(maxAge).toBe(total / 1000)
    expect(session.expiresAt - session.loginAt).toBe(total)
    const left = await redis.pttl(key(token))
    expect(left).toBeGreaterThan(idle - 5000)
    expect(left).toBeLessThanOrEqual(idle)
  })

  it('chaque visite repousse l\'inactivité, jamais la durée totale', async () => {
    const { token } = await open('DOULA')
    await redis.pexpire(key(token), 5000)
    await readSession(redis, token)
    expect(await redis.pttl(key(token))).toBeGreaterThan(HOUR - 5000)

    const session = JSON.parse((await redis.get(key(token)))!) as Session
    await redis.set(key(token), JSON.stringify({ ...session, expiresAt: Date.now() + 1000 }))
    expect(await readSession(redis, token)).not.toBeNull()
    expect(await redis.pttl(key(token))).toBeLessThanOrEqual(1000)
    await redis.set(key(token), JSON.stringify({ ...session, expiresAt: Date.now() - 1 }))
    expect(await readSession(redis, token)).toBeNull()
    expect(await redis.exists(key(token))).toBe(0)
  })

  it('une nouvelle session remplace l\'ancienne', async () => {
    const userId = randomUUID()
    const first = await open('DOULA', 'verify', userId)
    const second = await createSession(redis, { userId, role: 'DOULA', stage: 'full' }, first.token)
    expect(second.token).not.toBe(first.token)
    expect(await readSession(redis, first.token)).toBeNull()
    expect(await readSession(redis, second.token)).toMatchObject({ stage: 'full' })
  })

  it('déconnexion d\'un appareil, puis de tous', async () => {
    const userId = randomUUID()
    const [phone, laptop, tablet] = [await open('MOTHER', 'full', userId), await open('MOTHER', 'full', userId), await open('MOTHER', 'full', userId)]
    const stranger = await open()
    await closeSession(redis, phone.token)
    expect(await readSession(redis, phone.token)).toBeNull()
    expect(await readSession(redis, laptop.token)).not.toBeNull()
    await closeAllSessions(redis, userId)
    for (const { token } of [laptop, tablet]) expect(await readSession(redis, token)).toBeNull()
    expect(await readSession(redis, stranger.token)).not.toBeNull()
  })

  it('une session ouverte pendant la coupure ne sort jamais de la liste', async () => {
    const userId = randomUUID()
    const opened = await Promise.all(Array.from({ length: 60 }, async (_, i) => {
      if (i % 3 === 0) await closeAllSessions(redis, userId)
      return open('MOTHER', 'full', userId)
    }))
    await closeAllSessions(redis, userId)
    const alive = await Promise.all(opened.map(({ token }) => readSession(redis, token)))
    expect(alive.filter(Boolean)).toEqual([])
  })

  it('changer un rôle ou supprimer un compte coupe ses sessions', async () => {
    const user = await createUser()
    const before = await open('MOTHER', 'full', user.id)
    await changeRole(db, redis, user.id, 'DOULA')
    expect(await db.user.findUnique({ where: { id: user.id } })).toMatchObject({ role: 'DOULA' })
    expect(await readSession(redis, before.token)).toBeNull()

    const after = await open('DOULA', 'full', user.id)
    await deleteAccount(db, redis, user.id)
    expect(await readSession(redis, after.token)).toBeNull()
  })

  it('Redis ne contient pas l\'identifiant du cookie', async () => {
    const { token } = await open()
    expect((await redis.keys('session:*')).some(name => name.includes(token))).toBe(false)
  })
})

describe('limites', () => {
  it('laisse passer, puis fait attendre de plus en plus', async () => {
    const subject = randomUUID()
    const { free, wait } = LIMITS.twoFactorByUser
    for (let i = 0; i < free; i++) expect(await hitLimit(redis, 'twoFactorByUser', subject)).toBe(0)
    const waits = []
    for (let i = 0; i < 9; i++) {
      waits.push(Math.round(await hitLimit(redis, 'twoFactorByUser', subject) / wait))
      await redis.hset(`limit:twoFactorByUser:${subject}`, 'until', 0)
      expect(await hitLimit(redis, 'twoFactorByUser', subject)).toBe(0)
    }
    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 60, 60, 60])
  })

  it('cent essais simultanés ne dépassent pas la limite', async () => {
    const subject = randomUUID()
    const results = await Promise.all(Array.from({ length: 100 }, () => hitLimit(redis, 'startByIp', subject)))
    expect(results.filter(wait => wait === 0)).toHaveLength(LIMITS.startByIp.free)
  })
})
