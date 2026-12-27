import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { deliverAccountNotice } from '../../server/utils/account-notices'
import { readJourney, withdrawHealthConsent } from '../../server/utils/account'
import { readMotherAgenda } from '../../server/utils/agenda'
import { deliverAgendaNotice, planReminders } from '../../server/utils/agenda-notices'
import { deliverNotice, planNotices } from '../../server/utils/call-notices'
import { listClients, readClient } from '../../server/utils/doulas'
import { buildExport } from '../../server/utils/export'
import type { SealedMail } from '../../server/utils/mail'
import { sendMail } from '../../server/utils/mail'
import { maySend, seal, SENDS } from '../../server/utils/may-send'
import type { SendType } from '../../server/utils/may-send'
import { sendMessage } from '../../server/utils/messages'
import { extendPausedAccess, pauseJourney, readPause, resumeJourney } from '../../server/utils/pause'
import { createCallDoula, createUser, db, disconnect, giveProgram } from './factories'

afterAll(disconnect)

const SITE = 'http://localhost:3000', MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
const now = new Date()
const later = (ms: number, from = now) => new Date(from.getTime() + ms)
const box = () => {
  const mails: SealedMail[] = []
  return { mails, send: async (mail: SealedMail) => void mails.push(mail) }
}

describe('la décision d\'envoi', () => {
  it('pendant une pause, chaque type d\'envoi suit sa règle, et aucun n\'est oublié', async () => {
    const mother = await createUser(), doula = await createUser('DOULA')
    const ask = (type: SendType, who = mother) => maySend(db, type, { userId: who.id, email: who.email })
    // Avant : tout est permis, sauf le message de la semaine, qui a ses propres conditions
    for (const type of Object.keys(SENDS) as SendType[]) expect(Boolean(await ask(type)), type).toBe(type !== 'weekly')
    for (const contact of [true, false]) {
      await pauseJourney(db, mother.id, contact)
      for (const [type, { pause }] of Object.entries(SENDS) as [SendType, typeof SENDS[SendType]][]) {
        expect(Boolean(await ask(type)), `${type}, contact ${contact}`).toBe(pause === 'keep' || (pause === 'contact' && contact))
        if (type !== 'weekly') expect(Boolean(await ask(type, doula)), `${type}, vers une doula`).toBe(true)
      }
    }
    // Un appel pris sans compte, avec son adresse : c'est elle aussi
    expect(await maySend(db, 'call:DAY_BEFORE', { email: mother.email })).toBeNull()
  })

  it('sans autorisation, périmée, déjà utilisée ou pour une autre adresse : sendMail refuse', async () => {
    const mother = await createUser(), mail = { to: mother.email, subject: 'x', text: 'x', html: 'x' }
    const permit = (await maySend(db, 'login', { userId: mother.id, email: mother.email }))!
    const refused = /sans autorisation/
    await expect(sendMail(mail as SealedMail)).rejects.toThrow(refused)
    await expect(sendMail({ ...mail, permit: { ...permit } })).rejects.toThrow(refused)
    await expect(sendMail({ ...mail, to: 'autre@example.com', permit })).rejects.toThrow(refused)
  })

  it('le lien « Ma situation a changé » est en bas des envois automatiques, pas d\'une connexion', async () => {
    const mother = await createUser(), doula = await createUser('DOULA')
    const read = async (type: SendType, who: typeof mother) => seal({ to: who.email, subject: 's', text: 't', html: '<p></p></td></tr></table></td></tr></table></body></html>' }, (await maySend(db, type, { userId: who.id, email: who.email }))!, SITE)
    const mail = await read('sale:RECEIPT', mother)
    expect(mail.text).toContain(`${SITE}/espace/pause`)
    expect(mail.html).toMatch(/Ma situation a changé<\/a><\/p>\n<\/td>/)
    expect((await read('login', mother)).text).not.toContain('pause')
    expect((await read('sale:RECEIPT', doula)).text).not.toContain('pause')
  })
})

/** Une mère suivie, avec un rendez-vous demain et une séance de groupe. */
async function follow() {
  const mother = await createUser(), doula = await createCallDoula()
  const { enrollment } = await giveProgram(mother.id, { doulaId: doula.id })
  await db.enrollment.update({ where: { id: enrollment.id }, data: { includedAppointments: 5 } })
  const startsAt = later(20 * HOUR)
  const appointment = await db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula.id, startsAt, endsAt: later(90 * MINUTE, startsAt), datedAt: later(-DAY) } })
  return { mother, doula, enrollment, appointment }
}
const notices = (userId: string) => db.agendaNotice.findMany({ where: { userId } })

describe('pause pendant un envoi', () => {
  it('une seconde avant : le rappel déjà prévu ne part pas ; celui de la doula part', async () => {
    const { mother, doula } = await follow(), { mails, send } = box()
    await planReminders(db, now)
    const [hers] = await notices(mother.id), [theirs] = await notices(doula.id)
    await pauseJourney(db, mother.id, true)
    expect(await deliverAgendaNotice(db, hers!.id, send, SITE)).toBe('skipped')
    expect(await deliverAgendaNotice(db, theirs!.id, send, SITE)).toBe('sent')
    expect(mails.map(({ to }) => to)).toEqual([doula.email])
  })

  it('pendant l\'envoi, après la réservation du message : la dernière lecture l\'arrête', async () => {
    const { mother, appointment } = await follow(), { mails, send } = box()
    await planReminders(db, now)
    const [notice] = await notices(mother.id)
    // La pause arrive entre la prise du message et son départ : seule la pause est écrite, comme si le reste tardait
    const slow = new Proxy(db, { get: (target, key) => key !== 'agendaNotice'
      ? Reflect.get(target, key)
      : new Proxy(target.agendaNotice, { get: (table, name) => name !== 'findUniqueOrThrow'
          ? Reflect.get(table, name)
          : async (args: Parameters<typeof table.findUniqueOrThrow>[0]) => {
            const row = await table.findUniqueOrThrow(args)
            await db.journey.create({ data: { userId: mother.id, pausedAt: new Date() } })
            return row
          } }) })
    expect(await deliverAgendaNotice(slow, notice!.id, send, SITE)).toBe('skipped')
    expect(mails).toEqual([])
    expect((await db.appointment.findUniqueOrThrow({ where: { id: appointment.id } })).status, 'le rendez-vous reste').toBe('SCHEDULED')
  })

  it('un processus arrêté au milieu ne relance rien après la pause', async () => {
    const { mother } = await follow(), { mails, send } = box()
    const doula = await createUser('DOULA')
    const notice = await db.accountNotice.create({ data: { userId: mother.id, doulaId: doula.id, kind: 'DOULA_CHANGED', sendAt: later(-10 * MINUTE), claimedAt: later(-6 * MINUTE), tries: 1, expiresAt: later(DAY) } })
    await pauseJourney(db, mother.id, true)
    expect(await deliverAccountNotice(db, notice.id, send, SITE)).toBe('skipped')
    expect(mails).toEqual([])
  })

  it('un appel réservé sans compte, avec la même adresse : ses rappels s\'arrêtent, et reviennent pour un appel d\'après', async () => {
    const mother = await createUser(), doula = await createCallDoula(), { mails, send } = box(), startsAt = later(3 * DAY + HOUR)
    const call = await db.discoveryCall.create({ data: { firstName: 'Nina', email: mother.email, timezone: 'Europe/Paris', doulaId: doula.id, startsAt, endsAt: later(20 * MINUTE, startsAt) } })
    await db.$transaction(tx => planNotices(tx, call, 'BOOKED', ['GUEST'], now))
    await pauseJourney(db, mother.id, true)
    const reminder = await db.callNotice.findFirstOrThrow({ where: { callId: call.id, kind: 'DAY_BEFORE' } })
    expect(await deliverNotice(db, reminder.id, send, SITE, later(-DAY, startsAt))).toBe('skipped')
    expect(mails).toEqual([])
  })
})

describe('ce que la pause change', () => {
  it('sa doula est prévenue une fois, sans nom ni raison ; la mère choisit d\'être contactée', async () => {
    const { mother, doula, enrollment } = await follow(), { mails, send } = box()
    await pauseJourney(db, mother.id, true)
    await pauseJourney(db, mother.id, false)
    const told = await db.accountNotice.findMany({ where: { userId: doula.id, kind: 'CLIENT_PAUSED' } })
    expect(told).toHaveLength(1)
    await deliverAccountNotice(db, told[0]!.id, send, SITE)
    expect(mails[0]!.to).toBe(doula.email)
    expect(`${mails[0]!.subject} ${mails[0]!.text}`).not.toMatch(/bébé|grossesse|perte|deuil/i)
    expect((await readClient(db, doula.id, enrollment.id))!.pause).toEqual({ contact: false })
    expect((await listClients(db, doula.id)).clients).toMatchObject([{ isPaused: true }])
    expect(await readPause(db, mother.id)).toEqual({ contact: false })
    // Une autre doula n'en sait rien
    expect(await readClient(db, (await createUser('DOULA')).id, enrollment.id)).toBeNull()
  })

  it('un message de sa doula prévient par e-mail seulement si elle l\'accepte', async () => {
    for (const contact of [true, false]) {
      const { mother, doula } = await follow(), { mails, send } = box()
      await pauseJourney(db, mother.id, contact)
      await sendMessage(db, { motherId: mother.id, doulaId: doula.id }, doula.id, { sendId: randomUUID(), text: 'Je pense à toi.' })
      const notice = await db.accountNotice.findFirstOrThrow({ where: { userId: mother.id, kind: 'MESSAGE_WAITING' } })
      await deliverAccountNotice(db, notice.id, send, SITE, later(10 * MINUTE, new Date()))
      expect(mails).toHaveLength(contact ? 1 : 0)
    }
  })

  it('les séances et leurs thèmes disparaissent, les rendez-vous restent ; les dates s\'effacent sans lever la pause', async () => {
    const mother = await createUser(), { enrollment } = await giveProgram(mother.id, { type: 'GROUP' })
    await db.consent.create({ data: { userId: mother.id, type: 'HEALTH_DATA', textVersion: 'test', grantedAt: now } })
    await db.journey.create({ data: { userId: mother.id, dueDate: later(60 * DAY) } })
    expect((await readMotherAgenda(db, mother.id)).sessions).toHaveLength(6)
    await pauseJourney(db, mother.id, true)
    expect((await readMotherAgenda(db, mother.id)).sessions).toEqual([])
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).status, 'sa place est gardée').toBe('ACTIVE')
    await withdrawHealthConsent(db, mother.id)
    expect(await readJourney(db, mother.id)).toEqual({ consent: false, dueDate: null, birthDate: null })
    expect(await readPause(db, mother.id)).toEqual({ contact: true })
  })

  it('son export dit qu\'elle est en pause ; ni le journal, ni aucune colonne ne garde une raison', async () => {
    const { mother } = await follow()
    await pauseJourney(db, mother.id, false)
    const file = await buildExport(db, mother.id, [])
    expect(file.dates).toMatchObject({ contactAccepteEnPause: false })
    expect(file.dates!.pauseDepuis).toBeInstanceOf(Date)
    expect(await db.adminEvent.count({ where: { targetId: mother.id } })).toBe(0)
    const columns = await db.$queryRaw<{ column_name: string }[]>`SELECT column_name FROM information_schema.columns WHERE table_name = 'journeys' ORDER BY column_name`
    expect(columns.map(row => row.column_name)).toEqual(['birth_date', 'contact_wanted', 'created_at', 'due_date', 'extended_at', 'id', 'paused_at', 'resumed_at', 'updated_at', 'user_id'])
  })

  it('personne d\'autre qu\'une mère : la fonction refuse un autre compte', async () => {
    const doula = await createUser('DOULA')
    await expect(pauseJourney(db, doula.id, true)).rejects.toThrow()
    await expect(resumeJourney(db, doula.id)).rejects.toThrow()
  })
})

describe('reprise', () => {
  it('après deux mois : aucun ancien message, dates à redonner, et une seule personne peut la demander', async () => {
    const { mother, appointment } = await follow(), { mails, send } = box()
    await db.consent.create({ data: { userId: mother.id, type: 'HEALTH_DATA', textVersion: 'test', grantedAt: now } })
    await db.journey.create({ data: { userId: mother.id, dueDate: later(60 * DAY) } })
    await planReminders(db, now)
    await pauseJourney(db, mother.id, false)
    await resumeJourney(db, mother.id, later(HOUR))
    expect(await readPause(db, mother.id)).toBeNull()
    expect(await db.journey.findUniqueOrThrow({ where: { userId: mother.id } })).toMatchObject({ dueDate: null, birthDate: null, contactWanted: true })
    // Le rappel de la veille, passé pendant la pause, ne revient pas ; celui de l'heure d'avant est à venir, il part
    await planReminders(db, later(2 * HOUR))
    for (const { id } of await notices(mother.id)) await deliverAgendaNotice(db, id, send, SITE, later(2 * HOUR))
    expect(mails).toEqual([])
    const hourBefore = later(-50 * MINUTE, appointment.startsAt)
    await planReminders(db, hourBefore)
    for (const { id } of await notices(mother.id)) await deliverAgendaNotice(db, id, send, SITE, hourBefore)
    expect(mails).toHaveLength(1)
  })
})

describe('une pause ne prend rien à l\'accès acheté', () => {
  const read = async (userId: string) => (await db.enrollment.findFirstOrThrow({ where: { userId } })).endsAt.getTime()
  it('plusieurs pauses s\'additionnent, à la milliseconde, même relues en route par le worker', async () => {
    const mother = await createUser(), end = later(100 * DAY)
    await giveProgram(mother.id, { startsAt: later(-10 * DAY), endsAt: end })
    await db.enrollment.updateMany({ where: { userId: mother.id }, data: { createdAt: later(-10 * DAY) } })
    await pauseJourney(db, mother.id, false, now)
    const first = await resumeJourney(db, mother.id, later(12 * DAY + 5))
    expect(first.accessEnds!.getTime()).toBe(end.getTime() + 12 * DAY + 5)
    // Seconde pause, plus longue que l'accès qui reste : il avance avec elle, et ne finit jamais avant la reprise
    await pauseJourney(db, mother.id, false, later(20 * DAY))
    for (const days of [109, 110, 111, 130]) {
      await extendPausedAccess(db, later(days * DAY))
      expect(await read(mother.id)).toBeGreaterThan(later(days * DAY).getTime())
    }
    // « Pause » demandée deux fois : le début ne change pas
    await pauseJourney(db, mother.id, true, later(131 * DAY))
    const second = await resumeJourney(db, mother.id, later(140 * DAY))
    expect(second.accessEnds!.getTime()).toBe(end.getTime() + 12 * DAY + 5 + 120 * DAY)
    expect(await resumeJourney(db, mother.id, later(141 * DAY)), 'déjà reprise').toEqual({ accessEnds: null })
    expect(await read(mother.id)).toBe(second.accessEnds!.getTime())
  })

  it('un accès déjà fini ne revient pas', async () => {
    const mother = await createUser(), end = later(-2 * DAY)
    await giveProgram(mother.id, { startsAt: later(-50 * DAY), endsAt: end })
    await pauseJourney(db, mother.id, false, now)
    await resumeJourney(db, mother.id, later(9 * DAY))
    expect(await read(mother.id)).toBe(end.getTime())
  })
})
