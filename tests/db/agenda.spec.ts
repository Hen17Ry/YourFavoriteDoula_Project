import { afterAll, describe, expect, it } from 'vitest'
import type { Mail } from '../../server/utils/mail'
import { readDoulaAgenda, readMotherAgenda } from '../../server/utils/agenda'
import { deliverAgendaNotice, findDueAgendaNotices, planReminders } from '../../server/utils/agenda-notices'
import { cancelAppointment, getAppointmentMoveSlots, markAppointment, moveAppointment, previewHandOver } from '../../server/utils/appointments'
import { cancelSession, moveSession } from '../../server/utils/cohort-sessions'
import { reassignClient } from '../../server/utils/departure'
import { readProgram } from '../../server/utils/program'
import { getLocalDay } from '../../shared/utils/zones'
import { createCallDoula, createOffer, createUser, db, disconnect, giveProgram, redis } from './factories'

afterAll(disconnect)

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
const now = new Date('2027-02-01T08:00:00Z')
const after = (ms: number, from = now) => new Date(from.getTime() + ms)
const SITE = 'https://site.example'

/** Un groupe de six séances, une par semaine, à partir d'après-demain 10 h, heure de Paris. */
async function group() {
  const doula = await createCallDoula(), a = await createUser(), first = new Date('2027-02-03T09:00:00Z')
  const { cohort, offer, enrollment } = await giveProgram(a.id, { type: 'GROUP', doulaId: doula.id, firstSession: first, startsAt: after(-DAY), endsAt: after(200 * DAY) })
  const join = async (data: { status?: 'SUSPENDED' } = {}) => {
    const mother = await createUser()
    await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: doula.id, cohortId: cohort!.id, startsAt: after(-DAY), endsAt: after(200 * DAY), ...data } })
    return mother
  }
  const sessions = await db.cohortSession.findMany({ where: { cohortId: cohort!.id }, orderBy: { position: 'asc' } })
  return { doula, a, join, cohort: cohort!, sessions, enrollment, actor: { userId: doula.id, role: 'DOULA' as const } }
}
async function solo(doulaId?: string) {
  const mother = await createUser(), offer = await createOffer(), doula = doulaId ?? (await createCallDoula()).id
  const enrollment = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: doula, includedAppointments: 5, startsAt: after(-DAY), endsAt: after(200 * DAY) } })
  const put = (startsAt: Date) => db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula, startsAt, endsAt: after(90 * MINUTE, startsAt), datedAt: after(-DAY) } })
  return { mother, doula, enrollment, put }
}
/** Ce que ferait le processus d'envoi à ce moment, pour ces personnes seulement : les tests tournent en parallèle. */
async function runAt(time: Date, userIds: string[]) {
  const mails: Mail[] = []
  await planReminders(db, time)
  const mine = new Set((await db.agendaNotice.findMany({ where: { userId: { in: userIds } } })).map(({ id }) => id))
  for (const { id } of (await findDueAgendaNotices(db, time)).filter(({ id }) => mine.has(id))) await deliverAgendaNotice(db, id, async mail => void mails.push(mail), SITE, time)
  return mails.map(({ to, subject }) => ({ to, subject }))
}
const local = (date: Date, minute: number) => ({ day: getLocalDay(date.getTime(), 'Europe/Paris'), minute })

describe('le lien visio', () => {
  it('ni trop tôt, ni trop tard, ni à une suspendue, ni à une cliente d\'un autre groupe', async () => {
    const { a, join, sessions } = await group(), suspended = await join({ status: 'SUSPENDED' }), other = await group()
    const start = sessions[0]!.startsAt, end = sessions[0]!.endsAt
    const link = async (id: string, time: Date) => (await readMotherAgenda(db, id, time)).sessions.map(({ joinUrl }) => joinUrl)
    expect((await link(a.id, after(-10 * MINUTE - 1, start))).every(url => url === null)).toBe(true)
    expect(JSON.stringify(await readMotherAgenda(db, a.id, after(-11 * MINUTE, start)))).not.toContain('/appel/')
    expect(await link(a.id, after(-10 * MINUTE, start))).toEqual([`/espace/appel/${sessions[0]!.id}`, null, null, null, null, null])
    expect((await link(a.id, end)).every(url => url === null)).toBe(true)
    expect(JSON.stringify(await readMotherAgenda(db, suspended.id, start))).not.toMatch(/visio|\/appel\//)
    // Chacune ne voit que son groupe, et rien des autres participantes
    const view = await readMotherAgenda(db, other.a.id, start)
    expect(view.sessions.map(({ id }) => id)).toEqual(other.sessions.map(({ id }) => id))
    expect(JSON.stringify(await readMotherAgenda(db, a.id, start))).not.toMatch(new RegExp(`${suspended.id}|capacity|enrolled`))
  })

  it('un rendez-vous annulé, ou confié à une doula arrêtée, ne donne aucun lien', async () => {
    const { mother, doula, put } = await solo(), { id, startsAt } = await put(after(2 * DAY))
    const link = async () => (await readMotherAgenda(db, mother.id, startsAt)).appointments[0]!.joinUrl
    expect(await link()).toBe(`/espace/appel/${id}`)
    await db.user.update({ where: { id: doula }, data: { staffStatus: 'DISABLED' } })
    expect(await link()).toBeNull()
    await db.user.update({ where: { id: doula }, data: { staffStatus: 'ACTIVE' } })
    await db.appointment.update({ where: { id }, data: { status: 'CANCELLED' } })
    expect(await link()).toBeNull()
  })
})

describe('déplacer ou annuler une séance', () => {
  it('prévient toutes les inscrites, suspendues comprises ; le module suit, un module ouvert le reste', async () => {
    const { a, join, sessions, actor, doula } = await group(), b = await join({ status: 'SUSPENDED' })
    const opened = async (id: string, time: Date) => (await readProgram(db, { userId: id, role: 'MOTHER' }, { showDrafts: true }, time))!.modules.map(({ room }) => room === 'open')
    const before = await opened(a.id, now)
    expect(before.slice(0, 3)).toEqual([true, false, false])
    // La première séance, dont le module est ouvert, part de plus d'un mois ; la deuxième arrive demain
    expect(await moveSession(db, actor, sessions[0]!.id, local(after(31 * DAY), 600), now)).toBe('done')
    expect(await moveSession(db, actor, sessions[1]!.id, local(after(DAY), 600), now)).toBe('done')
    expect((await opened(a.id, after(1000))).slice(0, 3)).toEqual([true, true, false])
    const mails = await runAt(after(MINUTE), [a.id, b.id, doula.id])
    expect(mails.filter(({ to }) => to === a.email)).toHaveLength(2)
    expect(mails.filter(({ to }) => to === b.email)).toHaveLength(2)
    // La doula aussi, même si le changement vient d'elle : son calendrier suit
    expect(mails.filter(({ to }) => to === doula.email)).toHaveLength(2)
    expect(JSON.stringify(mails)).not.toMatch(/doula|groupe|visio/i)
  })

  it('une séance repoussée après la fin du groupe allonge l\'accès, jamais l\'inverse', async () => {
    const { cohort, sessions, actor, enrollment } = await group(), read = async () => (await db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).endsAt
    const before = await read(), late = after(150 * DAY)
    expect(await moveSession(db, actor, sessions[5]!.id, local(late, 600), now)).toBe('done')
    expect((await db.cohort.findUniqueOrThrow({ where: { id: cohort.id } })).endsAt.getTime()).toBeGreaterThan(late.getTime() - DAY)
    const longer = await read()
    expect(longer.getTime()).toBeGreaterThan(before.getTime())
    expect(await moveSession(db, actor, sessions[5]!.id, local(after(45 * DAY), 600), now)).toBe('done')
    expect(await read()).toEqual(longer)
  })

  it('une date écrite avec une mauvaise année n\'ouvre pas l\'accès pour des dizaines d\'années', async () => {
    const { sessions, actor, enrollment } = await group(), admin = await createUser('ADMIN')
    for (const who of [actor, { userId: admin.id, role: 'ADMIN' as const }]) {
      for (const day of ['2099-12-31', local(after(367 * DAY), 600).day]) expect(await moveSession(db, who, sessions[5]!.id, { day, minute: 600 }, now), day).toBe('date')
    }
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).endsAt).toEqual(enrollment.endsAt)
    expect(await moveSession(db, actor, sessions[5]!.id, local(after(360 * DAY), 600), now)).toBe('done')
  })

  it('refuse un conflit, une heure passée, et la doula d\'un autre groupe ; l\'administrateur peut', async () => {
    const { sessions, actor, doula, cohort } = await group(), other = await createCallDoula(), admin = await createUser('ADMIN')
    const { put } = await solo(doula.id)
    await put(new Date('2027-02-05T09:30:00Z'))
    const [first] = sessions, friday = new Date('2027-02-05T00:00:00Z')
    expect(await moveSession(db, actor, first!.id, local(friday, 600), now)).toBe('taken')
    expect(await moveSession(db, actor, first!.id, { day: '2027-01-30', minute: 600 }, now)).toBe('past')
    expect(await moveSession(db, { userId: other.id, role: 'DOULA' }, first!.id, local(friday, 900), now)).toBe('unknown')
    expect(await cancelSession(db, { userId: other.id, role: 'DOULA' }, first!.id, now)).toBe('unknown')
    expect(await moveSession(db, { userId: admin.id, role: 'ADMIN' }, first!.id, local(friday, 900), now)).toBe('done')
    expect(await db.agendaNotice.count({ where: { userId: doula.id, sessionId: first!.id, kind: 'MOVED' } })).toBe(1)
    expect(await db.adminEvent.findFirst({ where: { targetId: cohort.id, action: 'session_moved' } })).toMatchObject({ actorId: admin.id })
    expect(await cancelSession(db, actor, first!.id, new Date('2027-02-05T15:00:00Z'))).toBe('past')
  })

  it('annulée : son module reste disponible, et une nouvelle date la remet au programme', async () => {
    const { a, sessions, actor } = await group(), { id } = sessions[0]!
    expect(await cancelSession(db, actor, id, now)).toBe('done')
    expect(await cancelSession(db, actor, id, now)).toBe('past')
    expect((await readProgram(db, { userId: a.id, role: 'MOTHER' }, { showDrafts: true }, after(1000)))!.modules[0]!.room).toBe('open')
    expect((await readMotherAgenda(db, a.id, sessions[0]!.startsAt)).sessions[0]).toMatchObject({ status: 'CANCELLED', joinUrl: null })
    expect(await moveSession(db, actor, id, local(after(5 * DAY), 600), now)).toBe('done')
    expect((await readMotherAgenda(db, a.id, now)).sessions[0]).toMatchObject({ status: 'SCHEDULED' })
  })
})

describe('rappels', () => {
  it('24 heures et deux heures avant, une seule fois, même avec deux processus au même moment', async () => {
    const { a, sessions, doula } = await group(), start = sessions[0]!.startsAt, people = [a.id, doula.id]
    expect(await runAt(after(-DAY - MINUTE, start), people)).toHaveLength(0)
    const both = await Promise.all([runAt(after(-DAY, start), people), runAt(after(-DAY, start), people)])
    expect(both.flat().map(({ to }) => to).sort()).toEqual([a.email, doula.email].sort())
    expect(await runAt(after(-23 * HOUR, start), people)).toHaveLength(0)
    expect(await runAt(after(-2 * HOUR, start), people)).toHaveLength(2)
    expect(await runAt(after(-90 * MINUTE, start), people)).toHaveLength(0)
  })

  it('déplacée après l\'envoi d\'un rappel : le changement est annoncé, puis les rappels de la nouvelle heure', async () => {
    const { a, sessions, actor } = await group(), { id, startsAt } = sessions[0]!
    expect(await runAt(after(-20 * HOUR, startsAt), [a.id])).toHaveLength(1)
    const moved = after(-19 * HOUR, startsAt)
    expect(await moveSession(db, actor, id, local(after(3 * DAY, startsAt), 900), moved)).toBe('done')
    expect(await runAt(after(MINUTE, moved), [a.id])).toHaveLength(1)
    // L'ancienne heure passe sans un mot
    expect(await runAt(after(-2 * HOUR, startsAt), [a.id])).toHaveLength(0)
    const next = (await db.cohortSession.findUniqueOrThrow({ where: { id } })).startsAt
    expect(await runAt(after(-DAY, next), [a.id])).toHaveLength(1)
    expect(await runAt(after(-2 * HOUR, next), [a.id])).toHaveLength(1)
  })

  it('rien après une annulation, ni à une suspendue ; un processus arrêté reprend sans doubler ni envoyer trop tard', async () => {
    const { mother, put, doula } = await solo(), start = after(3 * DAY), { id } = await put(start)
    // Arrêté pendant six heures : le rappel de la veille part à la reprise, une fois
    expect(await runAt(after(-18 * HOUR, start), [mother.id])).toHaveLength(1)
    expect(await runAt(after(-17 * HOUR, start), [mother.id])).toHaveLength(0)
    await db.appointment.update({ where: { id }, data: { status: 'CANCELLED' } })
    expect(await runAt(after(-2 * HOUR, start), [mother.id, doula])).toHaveLength(0)
    const { join, sessions } = await group(), suspended = await join({ status: 'SUSPENDED' })
    expect(await runAt(after(-2 * HOUR, sessions[0]!.startsAt), [suspended.id])).toHaveLength(0)
    expect(await runAt(after(MINUTE, sessions[1]!.startsAt), [(await join()).id])).toHaveLength(0)
  })

  it('une annonce écrite avant l\'annulation ne part plus', async () => {
    const { mother, doula, put } = await solo(), { id, startsAt } = await put(after(5 * DAY))
    await db.agendaNotice.create({ data: { userId: mother.id, appointmentId: id, kind: 'BOOKED', forStart: startsAt, expiresAt: after(DAY) } })
    expect(await cancelAppointment(db, { doulaId: doula }, id, now)).toBe('done')
    const mails = await runAt(after(MINUTE), [mother.id, doula])
    const theirs = await db.user.findUniqueOrThrow({ where: { id: doula } })
    expect(mails.map(({ to }) => to).sort()).toEqual([mother.email, theirs.email].sort())
    expect(mails.every(({ subject }) => subject.startsWith('Annulé'))).toBe(true)
  })
})

describe('le calendrier suit', () => {
  /** Les e-mails entiers, pour lire l'invitation jointe. */
  async function mailsAt(time: Date, userIds: string[]) {
    const mails: Mail[] = []
    await planReminders(db, time)
    const rows = await db.agendaNotice.findMany({ where: { userId: { in: userIds } } })
    for (const { id } of rows) await deliverAgendaNotice(db, id, async mail => void mails.push(mail), SITE, time)
    return mails
  }

  it('rendez-vous déplacé puis annulé : le même événement, un numéro qui monte, chez les deux', async () => {
    const { mother, doula, put } = await solo(), { id } = await put(after(5 * DAY)), people = [mother.id, doula]
    const next = (await getAppointmentMoveSlots(db, redis, { motherId: mother.id }, id, now))!.find(slot => slot > after(3 * DAY).getTime())!
    expect(await moveAppointment(db, redis, { motherId: mother.id }, id, new Date(next), now)).toBe('done')
    const moved = await mailsAt(after(MINUTE), people)
    expect(moved.map(({ calendar }) => [calendar!.method, calendar!.event.id, calendar!.event.moves, calendar!.event.startsAt.getTime()])).toEqual(Array(2).fill(['REQUEST', id, 1, next]))
    expect(await cancelAppointment(db, { motherId: mother.id }, id, after(2 * MINUTE))).toBe('done')
    const gone = await mailsAt(after(3 * MINUTE), people)
    expect(gone.map(({ calendar }) => [calendar!.method, calendar!.event.id, calendar!.event.moves])).toEqual(Array(2).fill(['CANCEL', id, 2]))
    // Ni thème, ni jeton, ni prénom d'une cliente
    for (const { calendar, text } of [...moved, ...gone]) {
      expect(calendar!.event.title).toBe('Rendez-vous YourFavoriteDoula')
      expect(calendar!.event.url).not.toMatch(/[?#]/)
      expect(text).not.toMatch(/jeton|token/)
    }
  })

  it('absence à un rendez-vous : un mot sans reproche à la mère seule, dix minutes après', async () => {
    const { mother, doula, put } = await solo(), { id, startsAt } = await put(after(3 * DAY)), later = after(2 * HOUR, startsAt)
    expect(await markAppointment(db, doula, id, 'NO_SHOW', later)).toBe('done')
    const only = async (time: Date) => (await mailsAt(time, [mother.id, doula])).map(({ to, subject }) => ({ to, subject }))
    expect(await runAt(after(9 * MINUTE, later), [mother.id, doula])).toEqual([])
    expect(await only(after(11 * MINUTE, later))).toEqual([{ to: mother.email, subject: 'On reprend quand vous voulez' }])
    expect(await only(after(HOUR, later))).toEqual([])
  })

  it('changement d\'heure : le rappel part vingt-quatre heures avant, et l\'heure écrite est celle de la montre', async () => {
    const { mother, doula, put } = await solo(), start = new Date('2027-03-28T08:00:00Z')
    await db.enrollment.updateMany({ where: { userId: mother.id }, data: { endsAt: after(300 * DAY) } })
    await put(start)
    expect(await runAt(after(-DAY - MINUTE, start), [mother.id])).toEqual([])
    const [mail] = await mailsAt(after(-DAY, start), [mother.id])
    // La nuit du 28 mars, Paris passe à l'heure d'été : 8 h universelles font 10 h, et non plus 9 h
    expect(mail!.text).toMatch(/dimanche 28 mars à 10[ \u00A0\u202F]h/)
    expect(await runAt(after(-DAY, start), [doula])).toHaveLength(1)
  })

  it('l\'ancienne doula reçoit l\'annulation dans son agenda, une fois, sans rien sur la mère', async () => {
    const { mother, doula: before, enrollment, put } = await solo(), next = await createCallDoula(), admin = await createUser('ADMIN')
    const kept = await put(new Date('2027-02-08T09:00:00Z'))
    expect(await reassignClient(db, redis, admin.id, enrollment.id, next.id, [{ id: kept.id, to: 'keep' }], now)).toBe('done')
    const [mail, ...others] = await mailsAt(after(MINUTE, now), [before])
    expect(others).toEqual([])
    expect(mail!.calendar).toMatchObject({ method: 'CANCEL', event: { id: kept.id, startsAt: kept.startsAt, endsAt: kept.endsAt, moves: kept.moves + 1 } })
    expect(mail!.subject).not.toMatch(/doula|grossesse|b[ée]b[ée]/i)
    expect(mail!.text).not.toContain((await db.user.findUniqueOrThrow({ where: { id: mother.id } })).firstName)
    expect(await mailsAt(after(2 * MINUTE, now), [before])).toEqual([])

    // Revenu chez elle avant le départ de l'e-mail : rien à retirer
    expect(await reassignClient(db, redis, admin.id, enrollment.id, before, [{ id: kept.id, to: 'keep' }], now)).toBe('done')
    expect(await reassignClient(db, redis, admin.id, enrollment.id, next.id, [{ id: kept.id, to: 'keep' }], now)).toBe('done')
    expect(await reassignClient(db, redis, admin.id, enrollment.id, before, [{ id: kept.id, to: 'keep' }], now)).toBe('done')
    expect(await mailsAt(after(3 * MINUTE, now), [before])).toEqual([])
    expect((await mailsAt(after(3 * MINUTE, now), [next.id])).map(({ calendar }) => calendar?.method)).toContain('CANCEL')
  })
})

describe('confier une cliente', () => {
  it('ses rendez-vous sont gardés, déplacés ou annulés, avec contrôle des conflits', async () => {
    const { mother, doula: before, enrollment, put } = await solo(), next = await createCallDoula(), admin = await createUser('ADMIN'), busy = await solo(next.id)
    const [kept, moved, dropped] = [await put(new Date('2027-02-08T09:00:00Z')), await put(new Date('2027-02-09T09:00:00Z')), await put(new Date('2027-02-10T09:00:00Z'))]
    await busy.put(moved.startsAt)
    const preview = (await previewHandOver(db, redis, enrollment.id, next.id, now))!
    expect(preview.appointments.map(({ isFree }) => isFree)).toEqual([true, false, true])
    const give = (choices: Parameters<typeof reassignClient>[5]) => reassignClient(db, redis, admin.id, enrollment.id, next.id, choices, now)
    expect(await give([])).toBe('changed')
    expect(await give([{ id: kept.id, to: 'keep' }, { id: moved.id, to: 'keep' }, { id: dropped.id, to: 'cancel' }])).toBe('taken')
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).doulaId, 'rien n\'a bougé').toBe(before)
    const slot = new Date(preview.slots.find(value => value > '2027-02-12')!)
    expect(await give([{ id: kept.id, to: 'keep' }, { id: moved.id, to: slot }, { id: dropped.id, to: 'cancel' }])).toBe('done')
    const rows = await db.appointment.findMany({ where: { enrollmentId: enrollment.id }, orderBy: { id: 'asc' } })
    expect(rows.map(({ doulaId, status, startsAt }) => [doulaId, status, startsAt])).toEqual([[next.id, 'SCHEDULED', kept.startsAt], [next.id, 'SCHEDULED', slot], [before, 'CANCELLED', dropped.startsAt]])
    // L'ancienne ne voit plus rien et n'est plus rappelée
    expect(await readDoulaAgenda(db, before, now)).toMatchObject({ upcoming: [], toMark: [], past: [] })
    expect(await cancelAppointment(db, { doulaId: before }, kept.id, now)).toBe('unknown')
    expect(await runAt(after(-DAY, kept.startsAt), [before])).toHaveLength(0)
    expect((await runAt(after(-DAY, kept.startsAt), [mother.id, next.id])).length).toBeGreaterThan(1)
  })
})
