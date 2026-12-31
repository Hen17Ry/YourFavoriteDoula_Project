import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { changeEmail } from '../../server/utils/account'
import { deliverNotice, findDueNotices, planNotices, purgeWords, readWord } from '../../server/utils/call-notices'
import { countOldCalls, purgeCalls } from '../../server/utils/call-retention'
import { randomToken, sha256 } from '../../server/utils/crypto'
import { findProposalByToken, readProposal, sendProposal } from '../../server/utils/proposals'
import { pauseJourney } from '../../server/utils/pause'
import { deliverSaleNotice } from '../../server/utils/sale-notices'
import { buildExport } from '../../server/utils/export'
import { deleteAccount } from '../../server/utils/accounts'
import { findMeeting } from '../../server/utils/rooms/seats'
import { bookCall, cancelCall, findOwnCall, markCall, markUnsuitable, moveCall } from '../../server/utils/calls'
import type { Mail } from '../../server/utils/mail'
import { fromLocal } from '../../shared/utils/zones'
import { createCallDoula, createDoneCall, createOrder, createSoloOffer, createUser, db, disconnect, newCall, redis } from './factories'

afterAll(disconnect)

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const now = new Date()
const paris = (days: number, hour: number) => new Date(fromLocal(new Date(now.getTime() + days * DAY).toISOString().slice(0, 10), hour * 60, 'Europe/Paris'))
const SITE = 'https://site.example'

async function booked(startsAt = paris(3, 9)) {
  const doula = await createCallDoula(), mother = await createUser()
  const booking = await bookCall(db, redis, doula.id, await newCall(startsAt, { userId: mother.id }), now)
  if (booking.status !== 'booked') throw new Error(booking.status)
  const { id } = booking
  return { doula, id, email: mother.email, call: await db.discoveryCall.findUniqueOrThrow({ where: { id } }) }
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
  it('confirmation tout de suite, rappels 24 h et 2 h avant, chacun une seule fois', async () => {
    const { id, call, email, doula } = await booked()
    const first = await runAt(id, now)
    expect(subjects(first)).toEqual(['Nouvel appel', 'Votre appel'])
    expect(first.map(({ to }) => to).sort()).toEqual([email, doula.email].sort())
    expect(first.find(({ to }) => to === email)!.calendar).toMatchObject({ method: 'REQUEST', event: { id, moves: 0 } })
    expect(await runAt(id, now)).toEqual([])
    expect(await runAt(id, before(call, DAY + MINUTE))).toEqual([])
    expect(subjects(await runAt(id, before(call, DAY)))).toEqual(['Rappel, appel', 'Rappel, votre appel'])
    expect(await runAt(id, before(call, DAY - MINUTE))).toEqual([])
    expect(await runAt(id, before(call, 2 * HOUR + MINUTE))).toEqual([])
    expect(await runAt(id, before(call, 2 * HOUR))).toHaveLength(2)
    expect(await runAt(id, before(call, 2 * HOUR - MINUTE))).toEqual([])
  })

  it('l\'e-mail mène à son espace, où il faut être connectée : aucun lien secret', async () => {
    const { id, email } = await booked()
    const mail = (await runAt(id, now)).find(({ to }) => to === email)!
    expect(mail.text).toContain(`${SITE}/espace/rendez-vous/appel`)
    expect(mail.text).not.toMatch(/#[\w-]{20}/)
  })

  it('après une annulation : les deux avis, et aucun rappel', async () => {
    const { id, call, email, doula } = await booked()
    await runAt(id, now)
    await cancelCall(db, call, 'DOULA', 'Je suis malade.')
    const later = new Date(Date.now() + 1000)
    const mails = await runAt(id, later)
    expect(subjects(mails)).toEqual(['Appel annulé', 'Appel annulé'])
    // Le mot est pour la mère. Les deux calendriers retirent le même événement
    expect(mails.map(({ to, text }) => [to, text.includes('un mot, dans votre espace')]).sort()).toEqual([[doula.email, false], [email, true]].sort())
    expect(JSON.stringify(mails)).not.toContain('malade')
    for (const { calendar } of mails) expect(calendar).toMatchObject({ method: 'CANCEL', event: { id, moves: 1 } })
    expect(await readWord(db, call.userId!)).toMatchObject({ note: 'Je suis malade.', lead: null })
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
    expect(subjects(await runAt(id, now))).toEqual(['Appel déplacé', 'Nouvelle heure pour votre appel'])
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
    expect(subjects(await runAt(id, new Date(time.getTime() + MINUTE)))).toEqual(['Appel déplacé', 'Nouvelle heure pour votre appel'])
    expect(await runAt(id, before(call, 2 * HOUR))).toHaveLength(2)
  })

  it('processus arrêté : un rappel en retard part encore avant l\'appel, jamais après', async () => {
    const { id, call } = await booked()
    expect(subjects(await runAt(id, before(call, 30 * MINUTE)))).toEqual(['Rappel, appel à 9 h', expect.stringMatching(/^Rappel, votre appel est à/)])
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
    expect(await runAt(id, new Date(now.getTime() + MINUTE))).toHaveLength(2)
    const time = before(call, DAY)
    await runAt(id, time, fail({ code: 'ETIMEDOUT', timeoutType: 'SOCKET_TIMEOUT' }))
    expect(await runAt(id, new Date(time.getTime() + HOUR))).toEqual([])
    // Le suivant part normalement
    expect(await runAt(id, before(call, 2 * HOUR))).toHaveLength(2)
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

describe('juste avant, et juste après', () => {
  const pushed = async (callId: string, time: Date, isReceived = true) => {
    const users: string[] = []
    for (const { id } of await db.callNotice.findMany({ where: { callId, kind: 'SOON' } })) {
      await deliverNotice(db, id, async () => {
        throw new Error('aucun e-mail')
      }, SITE, time, async (userId) => {
        users.push(userId)
        return isReceived
      })
    }
    return users
  }

  it('dix minutes avant : une notification à chacune, une seule fois, et jamais un e-mail à la place', async () => {
    const { id, call, doula } = await booked()
    expect(await pushed(id, before(call, 11 * MINUTE))).toEqual([])
    expect((await pushed(id, before(call, 10 * MINUTE))).sort()).toEqual([call.userId, doula.id].sort())
    expect(await pushed(id, before(call, 9 * MINUTE))).toEqual([])
    const other = await booked()
    expect(await pushed(other.id, before(other.call, 10 * MINUTE), false)).toHaveLength(2)
    expect(await db.callNotice.count({ where: { callId: other.id, kind: 'SOON', sentAt: { not: null } } })).toBe(0)
  })

  it('déplacé, annulé, ou parcours en pause : la notification ne part pas', async () => {
    const moved = await booked(), cancelled = await booked(), paused = await booked()
    await moveCall(db, redis, moved.call, paris(5, 10), now)
    await cancelCall(db, cancelled.call, 'GUEST')
    await pauseJourney(db, paused.call.userId!, true, now)
    expect(await pushed(moved.id, before(moved.call, 10 * MINUTE))).toEqual([])
    expect(await pushed(cancelled.id, before(cancelled.call, 10 * MINUTE))).toEqual([])
    expect(await pushed(paused.id, before(paused.call, 10 * MINUTE))).toEqual([paused.doula.id])
  })

  it('réservé tard : seulement les rappels encore utiles', async () => {
    const kinds = async (ms: number) => {
      const { call } = await booked(), callId = call.id
      await db.callNotice.deleteMany({ where: { callId } })
      await db.$transaction(tx => planNotices(tx, call, 'BOOKED', ['GUEST'], before(call, ms)))
      return (await db.callNotice.findMany({ where: { callId } })).map(({ kind }) => kind).sort()
    }
    expect(await kinds(2 * DAY)).toEqual(['BOOKED', 'DAY_BEFORE', 'HOUR_BEFORE', 'SOON'])
    expect(await kinds(DAY + 20 * MINUTE)).toEqual(['BOOKED', 'HOUR_BEFORE', 'SOON'])
    expect(await kinds(2 * HOUR + 20 * MINUTE)).toEqual(['BOOKED', 'SOON'])
    expect(await kinds(9 * MINUTE)).toEqual(['BOOKED'])
  })

  it('une absence : un mot sans reproche, dix minutes après, et rien si la doula corrige', async () => {
    const { id, call, email, doula } = await booked(), ended = new Date(call.endsAt.getTime() + MINUTE), later = (ms: number) => new Date(ended.getTime() + ms)
    expect(await markCall(db, doula.id, id, 'NO_SHOW', ended)).toBe(true)
    expect(await runAt(id, later(9 * MINUTE))).toEqual([])
    const mails = await runAt(id, later(10 * MINUTE))
    expect(mails.map(({ to }) => to)).toEqual([email])
    expect(mails[0]!.text).toContain(`${SITE}/reserver`)
    expect(await runAt(id, later(HOUR))).toEqual([])
    const wrong = await booked()
    await markCall(db, wrong.doula.id, wrong.id, 'NO_SHOW', new Date(wrong.call.endsAt.getTime() + MINUTE))
    await markCall(db, wrong.doula.id, wrong.id, 'COMPLETED', new Date(wrong.call.endsAt.getTime() + 2 * MINUTE))
    expect(await runAt(wrong.id, new Date(wrong.call.endsAt.getTime() + 20 * MINUTE))).toEqual([])
  })

  it('une ancienne adresse reprise par une autre personne n\'ouvre ni l\'appel, ni la salle, et ne supprime rien', async () => {
    const { id, call, email } = await booked()
    await changeEmail(db, call.userId!, `${randomUUID()}@example.com`)
    const next = await createUser()
    await db.user.update({ where: { id: next.id }, data: { email } })
    expect((await findOwnCall(db, call.userId!, now))?.id).toBe(id)
    expect(await findOwnCall(db, next.id, now)).toBeNull()
    expect(await findMeeting(db, { userId: call.userId!, role: 'MOTHER' }, id, now)).not.toBeNull()
    expect(await findMeeting(db, { userId: next.id, role: 'MOTHER' }, id, now)).toBeNull()
    expect(await deleteAccount(db, redis, next.id)).toEqual([])
    expect(await db.discoveryCall.count({ where: { id } })).toBe(1)
  })

  it('pas adapté : un seul mot, même après un double appui ; elle change d\'avis, il ne part pas ; la note est dans l\'export', async () => {
    const letter = { reason: 'Demande un suivi à domicile.', message: 'Merci pour ce moment.', lead: 'DOULAS' as const }
    const { id, call, email, doula } = await booked(), ended = new Date(call.endsAt.getTime() + MINUTE), later = (ms: number) => new Date(ended.getTime() + ms)
    await markCall(db, doula.id, id, 'COMPLETED', ended)
    expect(await markUnsuitable(db, (await createCallDoula()).id, id, letter, ended)).toBe(false)
    expect(await Promise.all([markUnsuitable(db, doula.id, id, letter, ended), markUnsuitable(db, doula.id, id, letter, ended)])).toEqual([true, true])
    expect(await runAt(id, later(9 * MINUTE))).toEqual([])
    const mails = await runAt(id, later(10 * MINUTE))
    expect(mails.map(({ to }) => to)).toEqual([email])
    expect(mails[0]!.text).toContain(`${SITE}/espace/rendez-vous/appel`)
    expect(mails[0]!.text).not.toMatch(/adapté|domicile|Merci pour ce moment/)
    // Le mot se lit dans son espace, par elle seule, pendant 30 jours. Il est dans la copie de ses données, avec la note
    expect(await readWord(db, call.userId!)).toMatchObject({ note: 'Merci pour ce moment.', lead: 'DOULAS' })
    expect(await readWord(db, (await createUser()).id)).toBeNull()
    // Elle change d'adresse, et quelqu'un d'autre reprend l'ancienne : le mot ne la suit pas
    await changeEmail(db, call.userId!, `${randomUUID()}@example.com`)
    const next = await createUser()
    await db.user.update({ where: { id: next.id }, data: { email } })
    expect(await readWord(db, next.id)).toBeNull()
    expect(await readWord(db, call.userId!)).toMatchObject({ lead: 'DOULAS' })
    const copy = JSON.stringify(await buildExport(db, call.userId!, []))
    for (const part of ['Demande un suivi à domicile.', 'Merci pour ce moment.']) expect(copy).toContain(part)
    await db.callNotice.updateMany({ where: { callId: id, note: { not: null } }, data: { sentAt: new Date(Date.now() - 31 * DAY) } })
    expect(await readWord(db, call.userId!)).toBeNull()
    await purgeWords(db)
    expect(await db.callNotice.count({ where: { callId: id, note: { not: null } } })).toBe(0)

    const undone = await booked(), end = new Date(undone.call.endsAt.getTime() + MINUTE)
    await markCall(db, undone.doula.id, undone.id, 'COMPLETED', end)
    await markUnsuitable(db, undone.doula.id, undone.id, letter, end)
    expect(await markUnsuitable(db, undone.doula.id, undone.id, null, end)).toBe(true)
    expect(await runAt(undone.id, new Date(end.getTime() + 20 * MINUTE))).toEqual([])
    expect(await db.discoveryCall.findUnique({ where: { id: undone.id } })).toMatchObject({ notSuitableAt: null, notSuitableNote: null })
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
