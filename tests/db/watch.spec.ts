import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { ERASURE_LIFE, purgeErasures, replayErasures } from '../../server/utils/erasures'
import { countEvent, flushCounts, readCounts } from '../../server/utils/event-counts'
import { countView, flushUsage, purgeUsage, readUsage } from '../../server/utils/usage'
import { readMetrics } from '../../worker/metrics'
import { createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)
const AGENT = 'Mozilla/5.0 (Linux; Android 16) Chrome/150'

describe('comptes supprimés et anciennes sauvegardes', () => {
  it('une suppression laisse un numéro et une date, puis se refait si la personne revient', async () => {
    const user = await createUser()
    await deleteAccount(db, redis, user.id)
    const row = await db.accountErasure.findUniqueOrThrow({ where: { userId: user.id } })
    expect(Object.keys(row).sort()).toEqual(['erasedAt', 'userId'])
    // Une ancienne sauvegarde : la personne est revenue, et la liste d'alors ne la connaissait pas
    await db.accountErasure.delete({ where: { userId: user.id } })
    await db.user.create({ data: { id: user.id, email: `${randomUUID()}@example.com`, firstName: 'Claire', country: 'FR', timezone: 'Europe/Paris' } })
    const absent = randomUUID()
    expect(await replayErasures(db, redis, [user.id, user.id, absent])).toEqual({ erased: 1, absent: 1, failed: 0 })
    expect(await db.user.findUnique({ where: { id: user.id } })).toBeNull()
    expect(await db.accountErasure.count({ where: { userId: { in: [user.id, absent] } } })).toBe(2)
    await purgeErasures(db, new Date(Date.now() + ERASURE_LIFE - 60_000))
    expect(await db.accountErasure.count({ where: { userId: user.id } })).toBe(1)
  })
})

describe('compteurs', () => {
  it('fréquentation : un total par jour et par page', async () => {
    const now = new Date('2031-03-04T10:00:00Z'), view = { method: 'GET', status: 200, mode: 'navigate', agent: AGENT }
    for (const path of ['/charte', '/charte?x=1', '/espace/compte', '/articles/un-titre']) countView({ ...view, path })
    countView({ ...view, path: '/charte', status: 404 })
    countView({ ...view, path: '/charte', mode: 'cors' })
    await flushUsage(db, now)
    countView({ ...view, path: '/charte' })
    await flushUsage(db, now)
    expect((await readUsage(db, now)).pages).toEqual([{ page: '/charte', views: 3 }, { page: '/articles/…', views: 1 }])
    await purgeUsage(db, new Date('2033-01-01'))
    expect(await db.usageDay.count({ where: { day: new Date('2031-03-04') } })).toBe(0)
  })

  it('événements : des nombres dans Redis, lus par le worker avec le reste des mesures', async () => {
    const name = `essai_${Date.now()}`
    countEvent(name)
    countEvent(name)
    await flushCounts(redis)
    expect((await readCounts(redis))[name]).toBe(2)
    const metrics = await readMetrics({ db, redis, limits: { daily: 100, monthly: 3000 } })
    expect(metrics.yfd_events_total).toContainEqual([{ event: name }, 2])
    expect(metrics.yfd_backup_ok).toBe(0)
    for (const [key, value] of Object.entries(metrics)) for (const n of typeof value === 'number' ? [value] : value.map(([, n]) => n)) expect(Number.isFinite(n), key).toBe(true)
  })
})
