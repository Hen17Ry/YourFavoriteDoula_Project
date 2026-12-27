import { afterAll, describe, expect, it } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { keyedHash, sha256 } from '../../server/utils/crypto'
import { consumeEmailChange, startEmailChange, startIdentityCheck } from '../../server/utils/identity'
import { startLogin } from '../../server/utils/login-requests'
import { hitLimit } from '../../server/utils/rate-limit'
import { createSession, listSessions } from '../../server/utils/sessions'
import { getSetupSecret } from '../../server/utils/two-factor'
import { createUser, db, disconnect, redis } from './factories'
import { createFullAccount } from './full-account'

afterAll(disconnect)

async function countPersonalData(userId: string, email: string, enrollmentId: string) {
  const where = { userId }
  return {
    user: await db.user.count({ where: { id: userId } }),
    consents: await db.consent.count({ where }),
    journeys: await db.journey.count({ where }),
    enrollments: await db.enrollment.count({ where }),
    appointments: await db.appointment.count({ where: { enrollmentId } }),
    progress: await db.moduleProgress.count({ where }),
    deliveries: await db.weeklyMessageDelivery.count({ where }),
    plans: await db.plan.count({ where }),
    visits: await db.medicalVisit.count({ where }),
    shares: await db.notebookShare.count({ where: { motherId: userId } }),
    messages: await db.message.count({ where: { motherId: userId } }),
    calls: await db.discoveryCall.count({ where: { email } }),
  }
}

describe('deleteAccount', () => {
  it('supprime les données personnelles et de santé, et garde la commande sans lien', async () => {
    const { mother, doula, enrollment, order } = await createFullAccount()
    const other = await createFullAccount()
    const count = () => countPersonalData(mother.id, mother.email, enrollment.id)
    const countOther = () => countPersonalData(other.mother.id, other.mother.email, other.enrollment.id)
    const otherBefore = await countOther()
    expect(Object.values(await count()).every(n => n > 0)).toBe(true)

    await deleteAccount(db, redis, mother.id)

    expect(Object.values(await count()).every(n => n === 0)).toBe(true)
    const kept = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { payments: { include: { refunds: true } } },
    })
    expect(kept).toMatchObject({ userId: null, cohortId: null, totalCents: 49000, termsVersion: 'test' })
    expect(kept.payments[0]?.refunds).toHaveLength(1)

    expect(await db.user.count({ where: { id: doula.id } })).toBe(1)
    expect(await countOther()).toEqual(otherBefore)
  })

  it('refuse de supprimer une doula qui a encore des rendez-vous, sans rien effacer', async () => {
    const { doula, mother } = await createFullAccount()
    await expect(deleteAccount(db, redis, doula.id)).rejects.toMatchObject({ code: 'P2003' })
    expect(await db.user.count({ where: { id: { in: [doula.id, mother.id] } } })).toBe(2)
  })

  it('ne laisse rien dans Redis', async () => {
    const { mother } = await createFullAccount()
    const { token } = await createSession(redis, { userId: mother.id, role: 'MOTHER', stage: 'full' })
    await startIdentityCheck(redis, token)
    await getSetupSecret(redis, token, mother.id)
    await hitLimit(redis, 'exportByUser', mother.id)
    const change = await startEmailChange(redis, mother.id, 'nouvelle@example.com')
    const mark = [mother.id, sha256(token), keyedHash('email', mother.email)]
    const left = async () => (await redis.keys('*')).filter(key => mark.some(value => key.includes(value)))
    await startLogin(redis, mother.email, 'navigateur')
    expect((await left()).length).toBeGreaterThanOrEqual(7)
    await deleteAccount(db, redis, mother.id)
    expect(await left()).toEqual([])
    expect(await listSessions(redis, mother.id, token)).toEqual([])
    expect(await consumeEmailChange(redis, mother.id, change)).toBeNull()
  })

  it('supprime un compte vide', async () => {
    const { id } = await createUser()
    await deleteAccount(db, redis, id)
    expect(await db.user.count({ where: { id } })).toBe(0)
  })
})
