import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Redis } from 'ioredis'
import { deliverNotice, findDueNotices, planNotices } from '../../server/utils/call-notices'
import { countOldCalls, purgeCalls } from '../../server/utils/call-retention'
import { randomToken, sha256 } from '../../server/utils/crypto'
import { findProposalByToken, readProposal, sendProposal } from '../../server/utils/proposals'
import { deliverSaleNotice } from '../../server/utils/sale-notices'
import { bookCall, cancelCall, findCallByToken, moveCall } from '../../server/utils/calls'
import type { Mail } from '../../server/utils/mail'
import { fromLocal } from '../../shared/utils/zones'
import { startMailer } from '../../worker/mailer'
import { getTestRedisUrl } from './database'
import { createCallDoula, createDoneCall, createOffer, createOrder, createSoloOffer, createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const now = new Date()
const paris = (days: number, hour: number) => new Date(fromLocal(new Date(now.getTime() + days * DAY).toISOString().slice(0, 10), hour * 60, 'Europe/Paris'))
const SITE = 'https://site.example'

async function booked(startsAt = paris(3, 9)) {
  const doula = await createCallDoula()
  const id = randomUUID()
  const email = `${id}@example.com`
  const { status } = await bookCall(db, redis, doula.id, { id, firstName: 'Nina', email, channel: 'VIDEO', phone: null, timezone: 'America/Toronto', userId: null, startsAt }, now)
  expect(status).toBe('booked')
  return { doula, id, email, call: await db.discoveryCall.findUniqueOrThrow({ where: { id } }) }
}

/** Ce que ferait le processus d'envoi à ce moment, pour un seul appel : les tests tournent en parallèle. */
async function runAt(callId: string, time: Date, send?: (mail: Mail) => Promise<void>) {
  const mails: Mail[] = []
  const mine = new Set((await db.callNotice.findMany({ where: { callId } })).map(({ id }) => id))
  for (const { id } of (await findDueNotices(db, time, 0)).filter(({ id }) => mine.has(id))) {
    await deliverNotice(db, id, send ?? (async (mail) => {
      mails.push(mail)
    }), SITE, time).catch(() => {})
  }
  return mails
}
const subjects = (mails: Mail[]) => mails.map(({ subject }) => subject.split(' :')[0]).sort()
const before = (call: { startsAt: Date }, ms: number) => new Date(call.startsAt.getTime() - ms)

describe('messages', () => {
  it('confirmation tout de suite, rappels 24 h et 1 h avant, chacun une seule fois', async () => {
    const { id, call, email, doula } = await booked()
    const first = await runAt(id, now)
    expect(subjects(first)).toEqual(['Nouvel appel', 'Ton appel'])
    expect(first.map(({ to }) => to).sort()).toEqual([email, doula.email].sort())
    expect(first.find(({ to }) => to === email)!.calendar).toContain('BEGIN:VEVENT')
    expect(await runAt(id, now)).toEqual([])
    expect(await runAt(id, before(call, DAY + MINUTE))).toEqual([])
    expect(subjects(await runAt(id, before(call, DAY)))).toEqual(['Rappel, appel', 'Rappel, ton appel'])
    expect(await runAt(id, before(call, DAY - MINUTE))).toEqual([])
    expect(await runAt(id, before(call, HOUR + MINUTE))).toEqual([])
    expect(await runAt(id, before(call, HOUR))).toHaveLength(2)
    expect(await runAt(id, before(call, HOUR - MINUTE))).toEqual([])
  })

  it('le lien personnel marche, et l\'empreinte seule est en base', async () => {
    const { id, email } = await booked()
    const mail = (await runAt(id, now)).find(({ to }) => to === email)!
    const token = mail.text.match(/mon-appel#([\w-]{43})/)![1]!
    expect((await findCallByToken(db, token, now))!.id).toBe(id)
    expect(JSON.stringify([await db.callLink.findMany({ where: { callId: id } }), await db.callNotice.findMany({ where: { callId: id } })])).not.toContain(token)
  })

  it('après une annulation : les deux avis, et aucun rappel', async () => {
    const { id, call } = await booked()
    await runAt(id, now)
    await cancelCall(db, call, 'DOULA', 'Je suis malade.')
    const later = new Date(Date.now() + 1000)
    const mails = await runAt(id, later)
    expect(subjects(mails)).toEqual(['Appel annulé'])
    expect(mails[0]!.text).toContain('Je suis malade.')
    expect(await db.callNotice.count({ where: { callId: id, note: { not: null } } })).toBe(0)
    for (const ms of [DAY, HOUR, 0]) expect(await runAt(id, before(call, ms))).toEqual([])
  })

  it('annulé pendant l\'attente dans la file : rien ne part', async () => {
    const { id, call } = await booked()
    const reminder = await db.callNotice.findFirstOrThrow({ where: { callId: id, kind: 'DAY_BEFORE', party: 'GUEST' } })
    await cancelCall(db, call, 'GUEST')
    let sent = 0
    expect(await deliverNotice(db, reminder.id, async () => void sent++, SITE, before(call, DAY))).toBe('skipped')
    expect(sent).toBe(0)
  })

  it('après un déplacement : les rappels suivent la nouvelle heure, l\'ancienne ne rappelle plus', async () => {
    const { id, call } = await booked()
    await runAt(id, now)
    await moveCall(db, redis, call, paris(5, 10), now)
    expect(subjects(await runAt(id, now))).toEqual(['Appel déplacé', 'Nouvelle heure pour ton appel'])
    expect(await runAt(id, before(call, DAY))).toEqual([])
    expect(await runAt(id, before({ startsAt: paris(5, 10) }, DAY))).toHaveLength(2)
  })

  it('aller puis retour à la même heure après le rappel : pas de second rappel', async () => {
    const { id, call } = await booked()
    await runAt(id, now)
    const time = before(call, DAY)
    expect(await runAt(id, time)).toHaveLength(2)
    await db.doulaCalendar.update({ where: { doulaId: call.doulaId }, data: { minNoticeHours: 1 } })
    expect(await moveCall(db, redis, call, paris(5, 10), time)).toEqual({ status: 'moved' })
    expect(await moveCall(db, redis, call, call.startsAt, time)).toEqual({ status: 'moved' })
    expect(subjects(await runAt(id, new Date(time.getTime() + MINUTE)))).toEqual(['Appel déplacé', 'Nouvelle heure pour ton appel'])
    expect(await runAt(id, before(call, HOUR))).toHaveLength(2)
  })

  it('processus arrêté : un rappel en retard part encore avant l\'appel, jamais après', async () => {
    const { id, call } = await booked()
    expect(subjects(await runAt(id, before(call, 30 * MINUTE)))).toEqual(['Rappel, appel à 9 h', expect.stringMatching(/^Rappel, ton appel est à/)])
    const other = await booked()
    expect(await runAt(other.id, other.call.startsAt)).toEqual([])
    expect(await runAt(other.id, new Date(other.call.startsAt.getTime() + HOUR))).toEqual([])
  })

  it('deux processus en même temps : un seul envoi', async () => {
    const { id } = await booked()
    const [notice] = await db.callNotice.findMany({ where: { callId: id, kind: 'BOOKED', party: 'GUEST' } })
    let sent = 0
    const results = await Promise.all(Array.from({ length: 6 }, () => deliverNotice(db, notice!.id, async () => void sent++, SITE, now)))
    expect(sent).toBe(1)
    expect(results.filter(r => r === 'sent')).toHaveLength(1)
  })

  it('panne d\'envoi : nouvel essai ; issue inconnue : un rappel ne repart jamais', async () => {
    const { id, call } = await booked()
    const fail = (error: object) => async () => {
      throw Object.assign(new Error('nina@example.com'), error)
    }
    await runAt(id, now, fail({ code: 'ESOCKET', syscall: 'connect' }))
    expect(await db.callLink.count({ where: { callId: id } })).toBe(0)
    expect(await runAt(id, new Date(now.getTime() + MINUTE))).toHaveLength(2)
    const time = before(call, DAY)
    await runAt(id, time, fail({ code: 'ETIMEDOUT', timeoutType: 'SOCKET_TIMEOUT' }))
    expect(await runAt(id, new Date(time.getTime() + HOUR))).toEqual([])
    // Le suivant part normalement
    expect(await runAt(id, before(call, HOUR))).toHaveLength(2)
  })

  it('adresse refusée : on n\'insiste pas ; confirmation à l\'issue inconnue : un seul autre essai', async () => {
    const refused = await booked()
    let tries = 0
    const send = (error: object) => async () => {
      tries++
      throw Object.assign(new Error('x'), error)
    }
    await runAt(refused.id, now, send({ code: 'EENVELOPE', responseCode: 550 }))
    await runAt(refused.id, new Date(now.getTime() + HOUR), send({ code: 'EENVELOPE', responseCode: 550 }))
    expect(tries).toBe(2)
    const unknown = await booked()
    tries = 0
    for (const minutes of [0, 1, 6, 12, 18]) await runAt(unknown.id, new Date(now.getTime() + minutes * MINUTE), send({ code: 'ECONNECTION' }))
    expect(tries).toBe(4)
  })
})

// Dans ce fichier aussi : la suppression touche toute la table, et le processus d'envoi prendrait ces messages.
describe('propositions', () => {
  const later = (ms: number) => new Date(Date.now() + ms)
  async function propose({ installments = 1 }: { installments?: 1 | 3 } = {}) {
    const doula = await createCallDoula(), offer = await createSoloOffer(), call = await createDoneCall(doula.id)
    expect(await sendProposal(db, doula.id, { callId: call.id, offerId: offer.id, cohortId: null, installments })).toBe('sent')
    return { call, id: (await db.proposal.findFirstOrThrow({ where: { callId: call.id } })).id }
  }

  it('le lien : un jeton par e-mail, seule son empreinte est gardée ; il ne montre ni nom ni adresse', async () => {
    const { id, call } = await propose({ installments: 3 })
    const mails: Mail[] = []
    const notice = await db.saleNotice.findFirstOrThrow({ where: { proposalId: id } })
    expect(await deliverSaleNotice(db, notice.id, async mail => void mails.push(mail), 'http://localhost:3000')).toBe('sent')
    expect(await deliverSaleNotice(db, notice.id, async mail => void mails.push(mail), 'http://localhost:3000')).toBe('skipped')
    expect(mails.map(({ to }) => to)).toEqual([call.email])
    const token = mails[0]!.text.match(/proposition#([\w-]{43})/)![1]!
    expect(await findProposalByToken(db, token)).toBe(id)
    expect(await findProposalByToken(db, randomToken())).toBeNull()
    expect((await db.proposalLink.findMany({ where: { proposalId: id } })).map(({ tokenHash }) => tokenHash)).toEqual([sha256(token)])
    const view = await readProposal(db, id)
    expect(view).toMatchObject({ state: 'open', priceCents: 49000, isOther: false, schedule: [{ amountCents: 16334 }, { amountCents: 16333 }, { amountCents: 16333 }] })
    expect(JSON.stringify(view)).not.toMatch(new RegExp(`Nina|${call.email}`))
  })

  it('un ancien appel lié à une proposition valable ou à un paiement n\'est pas effacé', async () => {
    const { call, id } = await propose()
    const old = { startsAt: later(-900 * DAY), endsAt: later(-900 * DAY + 1) }
    const count = await countOldCalls(db, 365)
    await db.discoveryCall.update({ where: { id: call.id }, data: old })
    expect(await countOldCalls(db, 365)).toBe(count)
    await db.proposal.update({ where: { id }, data: { expiresAt: later(-DAY) } })
    expect(await countOldCalls(db, 365)).toBe(count + 1)
    await db.discoveryCall.update({ where: { id: call.id }, data: { startsAt: later(-DAY), endsAt: later(-DAY + 1) } })
  })
})

describe('suppression automatique', () => {
  const YEAR = 365 * DAY
  async function oldCall(data: { email?: string, userId?: string, status?: 'BOOKED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW', age?: number } = {}) {
    const { age = YEAR + DAY, email = `${randomUUID()}@example.com`, ...rest } = data
    const startsAt = new Date(now.getTime() - age)
    const doula = await createUser('DOULA')
    return db.discoveryCall.create({ data: { firstName: 'Nina', email, timezone: 'Europe/Paris', doulaId: doula.id, startsAt, endsAt: new Date(startsAt.getTime() + 20 * MINUTE), ...rest } })
  }
  const exists = async ({ id }: { id: string }) => await db.discoveryCall.count({ where: { id } }) === 1

  // Un seul test : la suppression touche toute la table, et la simulation la compte.
  it('efface seulement les vieux appels sans compte, par lots, et ne fait rien si la durée est invalide', async () => {
    const mother = await createUser()
    const client = await createUser()
    await createOrder(client.id)
    const kept = [
      await oldCall({ age: -3 * DAY }), await oldCall({ age: -3 * DAY, status: 'CANCELLED' }),
      await oldCall({ age: 10 * DAY, status: 'COMPLETED' }), await oldCall({ age: YEAR - DAY, status: 'CANCELLED' }),
      await oldCall({ email: mother.email, status: 'COMPLETED' }), await oldCall({ userId: mother.id }),
      await oldCall({ email: client.email, status: 'COMPLETED' }), await oldCall({ userId: client.id, status: 'CANCELLED' }),
    ]
    const old = [await oldCall({ status: 'COMPLETED' }), await oldCall({ status: 'CANCELLED' }), await oldCall({ status: 'NO_SHOW' }), await oldCall(), await oldCall({ age: 3 * YEAR })]
    await db.callLink.create({ data: { callId: old[0]!.id, tokenHash: randomUUID().replaceAll('-', '').repeat(2) } })

    for (const days of [undefined, null, 0, -1, 7, 365.5, Number.NaN, '365']) {
      expect(await purgeCalls(db, days, now), String(days)).toBe(0)
      expect(await countOldCalls(db, days, now)).toBe(0)
    }
    expect(await countOldCalls(db, 365, now)).toBe(old.length)
    expect(await exists(old[0]!)).toBe(true)

    expect(await purgeCalls(db, 365, now, 2)).toBe(old.length)
    for (const call of old) expect(await exists(call)).toBe(false)
    for (const call of kept) expect(await exists(call)).toBe(true)
    expect(await countOldCalls(db, 365, now)).toBe(0)
  })
})

// Dans ce fichier, et non dans un autre : ce processus enverrait les messages des tests lancés en parallèle.
describe('processus d\'envoi', () => {
  // Une base Redis à part : ces tests la vident, pendant que d'autres fichiers se servent de la leur.
  const url = new URL(getTestRedisUrl(process.env))
  url.pathname = '/9'
  const queueRedis = new Redis(url.href)
  beforeAll(() => queueRedis.flushdb())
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

  /** Un appel dans une heure et quelques secondes : son rappel doit partir dans `delay` ms. */
  async function callSoon(delay: number) {
    const doula = await createCallDoula()
    const startsAt = new Date(Date.now() + 3_600_000 + delay)
    const email = `${randomUUID()}@example.com`
    const call = await db.discoveryCall.create({ data: { firstName: 'Nina', email, timezone: 'Europe/Paris', doulaId: doula.id, startsAt, endsAt: new Date(startsAt.getTime() + 1_200_000) } })
    await db.$transaction(tx => planNotices(tx, call, 'BOOKED', ['GUEST'], new Date()))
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
    expect(mails.filter(({ to }) => to === email).map(({ subject }) => subject.split(' ')[0])).toEqual(['Ton', 'Rappel,'])
    await mailer.close()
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
