import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { Redis } from 'ioredis'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { planNotices } from '../../server/utils/call-notices'
import type { Mail } from '../../server/utils/mail'
import { pauseJourney } from '../../server/utils/pause'
import { startMailer } from '../../worker/mailer'
import { getTestRedisUrl } from './database'
import { createCallDoula, createOffer, createUser, createVisit, db, disconnect } from './factories'

afterAll(disconnect)

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE
const SITE = 'https://site.example'

// Passe seul, après les autres fichiers (vitest.config.ts) : ce processus enverrait leurs messages, et il mesure des heures.
describe('processus d\'envoi', () => {
  // Une base Redis à part : ces tests la vident, pendant que d'autres fichiers se servent de la leur.
  const url = new URL(getTestRedisUrl(process.env))
  url.pathname = '/9'
  const queueRedis = new Redis(url.href)
  beforeAll(async () => {
    await queueRedis.flushdb()
    // Les messages laissés par les autres fichiers partiraient avant les nôtres
    const waiting = { where: { sentAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } }
    await db.agendaNotice.updateMany(waiting)
    await db.accountNotice.updateMany(waiting)
    await db.callNotice.updateMany(waiting)
    await db.saleNotice.updateMany(waiting)
  })
  afterAll(async () => {
    await queueRedis.flushdb()
    queueRedis.disconnect()
  })

  const mails: Mail[] = []
  const start = (email: string, everyMs = 60_000) => startMailer({
    db, redisUrl: url.href, siteUrl: 'https://site.example', everyMs,
    send: async (mail) => {
      if (mail.to === email) mails.push(mail)
    },
  })
  const count = (email: string) => mails.filter(({ to }) => to === email).length
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 80 && !check(); i++) await sleep(100)
  }

  it('un rendez-vous : un seul e-mail, et Redis ne contient qu\'un numéro, ni nom, ni adresse, ni heure', async () => {
    const mother = await createUser(), doula = await createCallDoula(), offer = await createOffer(), from = (ms: number) => new Date(Date.now() + ms)
    const access = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: doula.id, includedAppointments: 5, startsAt: from(-DAY), endsAt: from(100 * DAY) } })
    const startsAt = from(3 * DAY)
    const { id } = await db.appointment.create({ data: { enrollmentId: access.id, doulaId: doula.id, startsAt, endsAt: new Date(startsAt.getTime() + 90 * MINUTE) } })
    await db.agendaNotice.create({ data: { userId: mother.id, appointmentId: id, kind: 'BOOKED', forStart: startsAt, expiresAt: startsAt } })
    const seen: string[] = [], sent: string[] = []
    const mailer = await startMailer({ db, redisUrl: url.href, siteUrl: SITE, everyMs: 300, send: async ({ to }) => {
      sent.push(to)
      for (const key of await queueRedis.keys('bull:*')) if (await queueRedis.type(key) === 'hash') seen.push(JSON.stringify(await queueRedis.hgetall(key)))
    } })
    await until(() => sent.includes(mother.email))
    // Deux relectures de plus : rien ne repart
    await sleep(700)
    await mailer.close()
    expect(sent.filter(to => to === mother.email)).toHaveLength(1)
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.join()).not.toMatch(/@|example|Test|visio|sealed/)
  })

  it('rappel d\'un rendez-vous médical : un seul e-mail, et Redis n\'a que son numéro', async () => {
    const mother = await createUser(), visit = await createVisit(mother.id, 'Lieu secret', new Date(Date.now() + DAY))
    await db.medicalVisit.update({ where: { id: visit.id }, data: { reminder: 'EMAIL', reminderHours: 24, remindAt: new Date(Date.now() - 1000) } })
    const [one, two] = await Promise.all([start(mother.email, 300), start(mother.email, 300)])
    await until(() => count(mother.email) === 1)
    const dump = JSON.stringify(await Promise.all((await queueRedis.keys('*')).map(async key => await queueRedis.type(key) === 'hash' ? queueRedis.hgetall(key) : key)))
    await sleep(700)
    await Promise.all([one.close(), two.close()])
    expect(count(mother.email)).toBe(1)
    expect(dump).not.toMatch(/secret|@|sealed/i)
  })

  /** Un appel dans deux heures et quelques secondes, réservé il y a une heure : son rappel doit partir dans `delay` ms. */
  async function callSoon(delay: number, email = `${randomUUID()}@example.com`) {
    const doula = await createCallDoula()
    const startsAt = new Date(Date.now() + 7_200_000 + delay)
    const call = await db.discoveryCall.create({ data: { firstName: 'Nina', email, timezone: 'Europe/Paris', doulaId: doula.id, startsAt, endsAt: new Date(startsAt.getTime() + 1_200_000) } })
    await db.$transaction(tx => planNotices(tx, call, 'BOOKED', ['GUEST'], new Date(Date.now() - 3_600_000)))
    return { email, call }
  }

  it('envoie la confirmation, puis le rappel au bon moment, une seule fois avec deux processus', async () => {
    const { email } = await callSoon(3000)
    const planned = Date.now() + 3000
    const [one, two] = await Promise.all([start(email, 300), start(email, 300)])
    await until(() => count(email) === 1)
    expect(count(email)).toBe(1)
    await until(() => count(email) === 2)
    expect(Date.now()).toBeGreaterThanOrEqual(planned - 1100)
    expect(Date.now()).toBeLessThan(planned + 3000)
    await sleep(1200)
    expect(count(email)).toBe(2)
    await Promise.all([one.close(), two.close()])
  })

  it('Redis vidé : le rappel est recréé depuis la base', async () => {
    const { email } = await callSoon(3000)
    const mailer = await start(email)
    await until(() => count(email) === 1)
    await queueRedis.flushdb()
    await mailer.sweep()
    await until(() => count(email) === 2)
    expect(mails.filter(({ to }) => to === email).map(({ subject }) => subject.split(' ')[0])).toEqual(['Votre', 'Rappel,'])
    await mailer.close()
  })

  it('parcours en pause, rappel déjà dans la file, processus arrêté, Redis vidé : le rappel ne part jamais', async () => {
    const mother = await createUser()
    await callSoon(3000, mother.email)
    const first = await start(mother.email, 300)
    await until(() => count(mother.email) === 1)
    await pauseJourney(db, mother.id, true)
    await first.close()
    await queueRedis.flushdb()
    const second = await start(mother.email, 300)
    await sleep(4000)
    await second.close()
    expect(count(mother.email)).toBe(1)
  })

  it('processus arrêté puis relancé : le rappel manqué part, sans répéter la confirmation', async () => {
    const { email } = await callSoon(1500)
    const first = await start(email)
    await until(() => count(email) === 1)
    await first.close()
    await queueRedis.flushdb()
    await sleep(2000)
    expect(count(email)).toBe(1)
    const second = await start(email)
    await until(() => count(email) === 2)
    await second.close()
    expect(count(email)).toBe(2)
  })

  it('Redis ne garde aucune donnée personnelle', async () => {
    const { email } = await callSoon(60_000)
    const mailer = await start(email)
    await until(() => count(email) === 1)
    const keys = await queueRedis.keys('*')
    const dump = JSON.stringify(await Promise.all(keys.map(async key => await queueRedis.type(key) === 'hash' ? queueRedis.hgetall(key) : key)))
    expect(dump).toContain('notice-')
    expect(dump).not.toMatch(/example\.com|Nina/)
    await mailer.close()
  })
})
