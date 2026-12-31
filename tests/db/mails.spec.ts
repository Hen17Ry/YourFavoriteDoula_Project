import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { changeEmail } from '../../server/utils/account'
import { applyMailEvent, countMail, listMailRefusals, purgeMailEvents, readMailUsage } from '../../server/utils/mail-events'
import type { MailEvent } from '../../server/utils/mail-provider'
import { createUser, db, disconnect } from './factories'

afterAll(disconnect)
const DAY = 86_400_000

describe('adresses qui refusent', () => {
  const event = (to: string, more: Partial<MailEvent> = {}): MailEvent => ({ id: `msg_${randomUUID()}`, kind: 'BOUNCED', isPermanent: true, to, at: new Date(), ...more })
  const mine = async (id: string) => (await listMailRefusals(db)).people.find(person => person.id === id)

  it('un refus répété compte une fois, et disparaît quand un e-mail arrive ou quand l\'adresse change', async () => {
    const user = await createUser(), refusal = event(user.email)
    await applyMailEvent(db, refusal)
    await applyMailEvent(db, refusal)
    expect(await db.mailRefusal.count({ where: { userId: user.id } })).toBe(1)
    expect(await mine(user.id)).toMatchObject({ firstName: 'Test', kind: 'BOUNCED', isPermanent: true })
    // Une remise plus ancienne n'efface pas un refus récent
    await applyMailEvent(db, event(user.email, { kind: 'DELIVERED', at: new Date(Date.now() - DAY) }))
    expect(await mine(user.id)).toBeDefined()
    await applyMailEvent(db, event(user.email, { kind: 'DELIVERED', at: new Date(Date.now() + 1000) }))
    expect(await mine(user.id)).toBeUndefined()
    await applyMailEvent(db, event(user.email))
    await changeEmail(db, user.id, `${randomUUID()}@example.com`)
    expect(await mine(user.id)).toBeUndefined()
  })

  it('une plainte arrête le message de la semaine et reste affichée ; une adresse inconnue n\'est qu\'un nombre', async () => {
    const user = await createUser()
    await db.messagePreference.create({ data: { userId: user.id, choice: 'EMAIL', weekday: 1, moment: 'MORNING' } })
    await applyMailEvent(db, event(user.email, { kind: 'COMPLAINED' }))
    expect((await db.messagePreference.findUniqueOrThrow({ where: { userId: user.id } })).choice).toBe('NONE')
    await applyMailEvent(db, event(user.email, { kind: 'DELIVERED', at: new Date(Date.now() + 1000) }))
    expect(await mine(user.id)).toMatchObject({ kind: 'COMPLAINED' })
    const { unknown } = await listMailRefusals(db), stranger = event('inconnue@example.com')
    await applyMailEvent(db, stranger)
    expect((await listMailRefusals(db)).unknown).toBe(unknown + 1)
    expect(JSON.stringify(await db.mailRefusal.findUnique({ where: { eventId: stranger.id } }))).not.toContain('inconnue')
    await db.mailRefusal.updateMany({ where: { userId: user.id }, data: { at: new Date(Date.now() - 31 * DAY) } })
    await purgeMailEvents(db)
    expect(await db.mailRefusal.count({ where: { userId: user.id } })).toBe(0)
  })
})

describe('limite d\'envoi', () => {
  // Une date à part : les autres tests n'y écrivent pas
  const now = new Date('2031-05-20T22:30:00Z'), limits = { daily: 10, monthly: 100 }
  beforeEach(() => db.mailDay.deleteMany({ where: { day: { gte: new Date('2031-01-01') } } }))
  const fill = (sent: number, day = '2031-05-20') => db.mailDay.create({ data: { day: new Date(day), sent } })

  it('près de la limite, seuls les codes partent ; chaque administrateur est prévenu une fois', async () => {
    const admin = await createUser('ADMIN'), alerts = () => db.accountNotice.count({ where: { userId: admin.id, kind: 'MAIL_LIMIT' } })
    await fill(7)
    await countMail(db, 'weekly', limits, now)
    expect(await alerts()).toBe(0)
    await countMail(db, 'weekly', limits, now)
    expect(await alerts()).toBe(1)
    // 9 sur 10 : la dernière place est gardée
    await expect(countMail(db, 'weekly', limits, now)).rejects.toMatchObject({ code: 'EQUOTA', responseCode: 452 })
    await countMail(db, 'login', limits, now)
    await countMail(db, 'account:MAIL_LIMIT', limits, now)
    expect(await alerts()).toBe(1)
    expect(await readMailUsage(db, limits, now)).toMatchObject({ today: 11, isNear: true, isHeld: true })
    // Le lendemain, en temps universel, tout repart
    await countMail(db, 'weekly', limits, new Date('2031-05-21T00:00:01Z'))
  })

  it('la limite du mois compte aussi, et zéro veut dire sans limite', async () => {
    await fill(95, '2031-05-02')
    await expect(countMail(db, 'sale:RECEIPT', limits, now)).rejects.toMatchObject({ code: 'EQUOTA' })
    await countMail(db, 'sale:RECEIPT', { daily: 0, monthly: 0 }, now)
    expect(await readMailUsage(db, limits, new Date('2031-06-01T08:00:00Z'))).toMatchObject({ today: 0, month: 0, isNear: false })
  })
})
