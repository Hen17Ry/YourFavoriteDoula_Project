import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { markUnsuitable } from '../../server/utils/calls'
import { planNotices } from '../../server/utils/call-notices'
import { checkMailText, mails as current, saveMailText } from '../../server/utils/mail-texts'
import { listMothers, readService, searchAll } from '../../server/utils/people'
import { openAccount, packSignup } from '../../server/utils/signup'
import { openOwn, readSituation } from '../../server/utils/situation'
import { hideGuide, readGuide } from '../../server/utils/space'
import { createCallDoula, createDoneCall, createSoloOffer, createUser, db, disconnect, giveProgram } from './factories'

afterAll(disconnect)

const DAY = 86_400_000
const request = (email: string, firstName = 'Nina') => packSignup({ email, firstName, timezone: 'Europe/Paris', terms: 'charte-2 confidentialite-1' })
const address = () => `${randomUUID()}@example.com`
async function propose(callId: string, doulaId: string, expiresAt = new Date(Date.now() + DAY)) {
  const offer = await createSoloOffer()
  return db.proposal.create({ data: { callId, callDoulaId: doulaId, offerId: offer.id, priceCents: 49000, currency: 'EUR', installmentCount: 1, includedAppointments: 5, accessMonths: 6, status: 'SENT', expiresAt } })
}
const bookFor = (doulaId: string, more: object) => {
  const start = Date.now() + 5 * DAY + Math.floor(Math.random() * 1e9)
  return db.discoveryCall.create({ data: { doulaId, firstName: 'Nina', email: address(), timezone: 'Europe/Paris', startsAt: new Date(start), endsAt: new Date(start + 1_200_000), ...more } })
}

describe('compte gratuit', () => {
  it('une mère, avec la version des textes acceptés, et l\'appel déjà réservé avec cette adresse', async () => {
    const email = address(), doula = await createCallDoula(), call = await bookFor(doula.id, { email })
    const { userId, isNew } = (await openAccount(db, request(email)))!
    expect(isNew).toBe(true)
    expect(await db.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ role: 'MOTHER', staffStatus: null, firstName: 'Nina', country: 'FR', termsVersion: 'charte-2 confidentialite-1' })
    expect((await db.discoveryCall.findUniqueOrThrow({ where: { id: call.id } })).userId).toBe(userId)
    expect(await db.enrollment.count({ where: { userId } })).toBe(0)
  })

  it('deux confirmations en même temps : un seul compte', async () => {
    const email = address(), opened = await Promise.all([1, 2, 3].map(() => openAccount(db, request(email))))
    expect(new Set(opened.map(result => result!.userId)).size).toBe(1)
    expect(opened.filter(result => result!.isNew)).toHaveLength(1)
  })

  it('un compte ouvert entre-temps garde son prénom et son rôle ; un membre arrêté n\'entre pas', async () => {
    const mother = await createUser(), doula = await createUser('DOULA'), stopped = await createUser('DOULA')
    await db.user.update({ where: { id: stopped.id }, data: { staffStatus: 'DISABLED' } })
    expect(await openAccount(db, request(mother.email, 'Intrus'))).toEqual({ userId: mother.id, isNew: false })
    expect(await openAccount(db, request(doula.email, 'Intrus'))).toEqual({ userId: doula.id, isNew: false })
    expect(await openAccount(db, request(stopped.email, 'Intrus'))).toBeNull()
    expect(await db.user.findMany({ where: { id: { in: [mother.id, doula.id] }, firstName: 'Intrus' } })).toEqual([])
    expect((await db.user.findUniqueOrThrow({ where: { id: doula.id } })).role).toBe('DOULA')
  })
})

describe('accueil selon la situation', () => {
  it('du compte gratuit à l\'accès terminé, toujours la plus avancée', async () => {
    const mother = await createUser(), doula = await createCallDoula(), state = async () => (await readSituation(db, mother.id)).state
    expect(await state()).toBe('free')
    const call = await bookFor(doula.id, { userId: mother.id })
    expect(await state()).toBe('call')
    await db.discoveryCall.update({ where: { id: call.id }, data: { status: 'CANCELLED' } })
    const done = await createDoneCall(doula.id, { userId: mother.id })
    expect(await state()).toBe('called')
    const proposal = await propose(done.id, doula.id)
    expect(await state()).toBe('proposal')
    await db.proposal.update({ where: { id: proposal.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect(await state()).toBe('free')
    const { enrollment } = await giveProgram(mother.id, { doulaId: doula.id })
    expect(await state()).toBe('care')
    await db.enrollment.update({ where: { id: enrollment.id }, data: { startsAt: new Date(Date.now() - 9 * DAY), endsAt: new Date(Date.now() - DAY) } })
    expect(await state()).toBe('ended')
  })

  it('l\'appel et la proposition d\'une autre restent invisibles, et aucun lien ne s\'ouvre', async () => {
    const mother = await createUser(), other = await createUser(), doula = await createCallDoula()
    await bookFor(doula.id, { userId: other.id })
    await propose((await createDoneCall(doula.id, { email: other.email })).id, doula.id)
    expect(await readSituation(db, mother.id)).toEqual({ state: 'free' })
    expect([await openOwn(db, mother.id, 'call'), await openOwn(db, mother.id, 'proposal')]).toEqual([null, null])
    expect(await openOwn(db, other.id, 'call')).toMatch(/^\/mon-appel#[\w-]{43}$/)
    expect(await openOwn(db, other.id, 'proposal')).toMatch(/^\/proposition#[\w-]{43}$/)
  })
})

describe('après un appel : pas adapté', () => {
  it('seulement un appel fait, à elle, sans proposition en cours', async () => {
    const [a, b] = [await createCallDoula(), await createCallDoula()], done = await createDoneCall(a.id), booked = await bookFor(a.id, {})
    expect(await markUnsuitable(db, b.id, done.id, true)).toBe(false)
    expect(await markUnsuitable(db, a.id, booked.id, true)).toBe(false)
    expect(await markUnsuitable(db, a.id, done.id, true)).toBe(true)
    expect((await db.discoveryCall.findUniqueOrThrow({ where: { id: done.id } })).notSuitableAt).not.toBeNull()
    expect(await markUnsuitable(db, a.id, done.id, false)).toBe(true)
    await propose(done.id, a.id)
    expect(await markUnsuitable(db, a.id, done.id, true)).toBe(false)
  })

  it('la mère n\'en lit rien', async () => {
    const mother = await createUser(), doula = await createCallDoula(), done = await createDoneCall(doula.id, { userId: mother.id })
    await markUnsuitable(db, doula.id, done.id, true)
    expect(await readSituation(db, mother.id)).toEqual({ state: 'free' })
  })
})

describe('pour commencer', () => {
  it('se coche par les vraies actions, se masque, et disparaît en pause', async () => {
    const doula = await createUser('DOULA'), who = { userId: doula.id, role: 'DOULA' as const }
    expect((await readGuide(db, who))!.every(({ done }) => !done)).toBe(true)
    await db.doulaCalendar.create({ data: { doulaId: doula.id, meetingUrl: 'https://visio.example.com/appel' } })
    expect((await readGuide(db, who))!.filter(({ done }) => done).map(({ key }) => key)).toEqual(['link'])
    await hideGuide(db, doula.id)
    expect(await readGuide(db, who)).toBeNull()

    const mother = await createUser(), her = { userId: mother.id, role: 'MOTHER' as const }
    expect(await readGuide(db, her)).toHaveLength(3)
    await db.journey.create({ data: { userId: mother.id, pausedAt: new Date() } })
    expect(await readGuide(db, her)).toBeNull()
  })
})

describe('personnes, pour l\'administrateur', () => {
  it('ni adresse, ni date, ni pause dans la liste ou la recherche', async () => {
    const name = `Zélie${randomUUID().slice(0, 8)}`, mother = await createUser(), doula = await createCallDoula()
    await db.user.update({ where: { id: mother.id }, data: { firstName: name } })
    await giveProgram(mother.id, { doulaId: doula.id })
    await db.journey.create({ data: { userId: mother.id, dueDate: new Date('2027-04-23'), pausedAt: new Date() } })
    const listed = (await listMothers(db, { state: 'active' })).mothers.find(({ id }) => id === mother.id)!
    expect(listed).toMatchObject({ firstName: name, state: 'active', doula: { id: doula.id } })
    const found = await searchAll(db, name.toLowerCase())
    expect(found.users.map(({ id }) => id)).toEqual([mother.id])
    expect(JSON.stringify([listed, found])).not.toMatch(/@|dueDate|birthDate|paused|2027-04/i)
    // Une adresse se cherche entière : un morceau ne trouve personne
    expect((await searchAll(db, mother.email.toUpperCase())).users.map(({ id }) => id)).toEqual([mother.id])
    expect((await searchAll(db, mother.email.slice(0, 12) + '@')).users).toEqual([])
  })

  it('état du service : un e-mail en retard se compte', async () => {
    // Dans vingt-cinq ans : aucun e-mail d'un autre test n'attend encore
    const now = new Date('2051-06-01T09:00:00Z'), doula = await createCallDoula(), call = await bookFor(doula.id, {}), after = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
    expect((await readService(db, now)).lateMails).toBe(0)
    const notice = await db.callNotice.create({ data: { callId: call.id, kind: 'BOOKED', party: 'GUEST', forStart: call.startsAt, sendAt: after(-5), expiresAt: after(60) } })
    expect((await readService(db, now)).lateMails).toBe(0)
    await db.callNotice.update({ where: { id: notice.id }, data: { sendAt: after(-11) } })
    expect((await readService(db, now)).lateMails).toBe(1)
  })
})

describe('textes des e-mails', () => {
  it('ni mot entre accolades perdu, ni lien, ni objet qui en dit trop, ni texte de sécurité', () => {
    const { subject } = mails.weekly
    expect(checkMailText('weekly.subject', subject)).toBeNull()
    expect(checkMailText('weekly.subject', 'Votre grossesse cette semaine')).toBe('subject')
    expect(checkMailText('weekly.subject', 'Voyez www.autre.example')).toBe('link')
    expect(checkMailText('weekly.subject', 'Bonjour {inconnu}')).toBe('slots')
    expect(checkMailText('weekly.subject', '<b>Bonjour</b>')).toBe('characters')
    expect(checkMailText('weekly.subject', 'a'.repeat(81))).toBe('long')
    for (const key of ['login.subject', 'signup.fresh.text', 'waiting.urgent', 'inconnu', '__proto__.x', 'weekly.passed.text']) expect(checkMailText(key, 'Bonjour'), key).toBe('characters')
  })

  it('part changé, revient au texte du code, et laisse une trace sans le texte', async () => {
    // Un texte qu'aucun autre fichier de test ne relit pendant ce temps
    const admin = await createUser('ADMIN'), text = 'Votre message du jour'
    expect(await saveMailText(db, admin.id, 'reviewerInvitation.subject', text)).toBe('done')
    expect(current.reviewerInvitation.subject).toBe(text)
    expect(await saveMailText(db, admin.id, 'reviewerInvitation.subject', null)).toBe('done')
    expect(current.reviewerInvitation.subject).toBe(mails.reviewerInvitation.subject)
    expect(await saveMailText(db, admin.id, 'login.subject', 'Autre')).toBe('unknown')
    const events = await db.adminEvent.findMany({ where: { actorId: admin.id } })
    expect(events.map(({ action }) => action).sort()).toEqual(['mail_reset', 'mail_updated'])
    expect(JSON.stringify(events)).not.toContain(text)
  })
})

describe('délais des rappels', () => {
  it('ceux choisis par l\'administrateur servent aux appels suivants', async () => {
    const doula = await createCallDoula(), call = await bookFor(doula.id, {}), start = call.startsAt.getTime()
    // Annulé à la fin : le réglage est commun à tout le site, donc à tous les autres tests
    const undo = new Error('annuler'), times: Record<string, number> = {}
    await expect(db.$transaction(async (tx) => {
      const delays = { firstReminderHours: 48, lastReminderMinutes: 30 }
      await tx.setting.upsert({ where: { id: 1 }, update: delays, create: { id: 1, ...delays } })
      await planNotices(tx, call, 'BOOKED', ['GUEST'], new Date())
      for (const { kind, sendAt } of await tx.callNotice.findMany({ where: { callId: call.id } })) times[kind] = (start - sendAt.getTime()) / 60_000
      throw undo
    })).rejects.toBe(undo)
    expect(times).toMatchObject({ DAY_BEFORE: 48 * 60, HOUR_BEFORE: 30 })
  })
})
