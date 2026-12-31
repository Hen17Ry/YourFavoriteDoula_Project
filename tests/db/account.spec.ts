import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { changeEmail, readJourney, readMarketing, saveJourney, saveMarketing, withdrawHealthConsent } from '../../server/utils/account'
import { sha256 } from '../../server/utils/crypto'
import { buildExport } from '../../server/utils/export'
import { consumeEmailChange, consumeIdentityCode, startEmailChange, startIdentityCheck } from '../../server/utils/identity'
import { closeOtherSessions, closeSessionById, createSession, listSessions, readSession } from '../../server/utils/sessions'
import { at, createUser, createWeeklyMessage, db, disconnect, redis } from './factories'
import { createFullAccount } from './full-account'

afterAll(disconnect)
const dates = { dueDate: '2027-03-14', birthDate: null }
const empty = { consent: false, dueDate: null, birthDate: null }

describe('accord et dates', () => {
  it('sans accord, aucune date n\'est écrite', async () => {
    const { id } = await createUser()
    expect(await saveJourney(db, id, dates, false)).toBe(false)
    expect(await db.journey.count({ where: { userId: id } })).toBe(0)
    expect(await readJourney(db, id)).toEqual(empty)
  })

  it('l\'accord, son retrait puis un nouvel accord gardent tout l\'historique', async () => {
    const { id } = await createUser()
    expect(await saveJourney(db, id, dates, true)).toBe(true)
    expect(await saveJourney(db, id, { dueDate: '2027-03-15', birthDate: '2027-03-10' }, false)).toBe(true)
    expect(await readJourney(db, id)).toEqual({ consent: true, dueDate: '2027-03-15', birthDate: '2027-03-10' })

    const weekly = await createWeeklyMessage(4)
    await db.weeklyMessageDelivery.create({ data: { userId: id, weeklyMessageId: weekly.id, channel: 'EMAIL' } })
    await db.journey.update({ where: { userId: id }, data: { pausedAt: at(0) } })
    await withdrawHealthConsent(db, id)
    expect(await readJourney(db, id)).toEqual(empty)
    expect(await db.journey.findUnique({ where: { userId: id } })).toMatchObject({ dueDate: null, birthDate: null, pausedAt: at(0) })
    expect(await db.weeklyMessageDelivery.count({ where: { userId: id } })).toBe(0)
    expect(await saveJourney(db, id, dates, false)).toBe(false)

    await saveJourney(db, id, dates, true)
    const history = await db.consent.findMany({ where: { userId: id }, orderBy: { grantedAt: 'asc' } })
    expect(history.map(c => [c.type, c.textVersion, Boolean(c.withdrawnAt)])).toEqual([['HEALTH_DATA', 'sante-4', true], ['HEALTH_DATA', 'sante-4', false]])
  })

  it('retrait et enregistrement en même temps : jamais une date sans accord', async () => {
    for (let i = 0; i < 10; i++) {
      const { id } = await createUser()
      await saveJourney(db, id, dates, true)
      await Promise.all([withdrawHealthConsent(db, id), saveJourney(db, id, dates, false), saveJourney(db, id, dates, false)])
      const { dueDate } = await db.journey.findUniqueOrThrow({ where: { userId: id } })
      expect(dueDate).toBeNull()
    }
  })

  it('messages d\'information : désactivés au départ, séparés de la santé', async () => {
    const { id } = await createUser()
    expect(await readMarketing(db, id)).toBe(false)
    await Promise.all([saveMarketing(db, id, true), saveMarketing(db, id, true)])
    expect(await readMarketing(db, id)).toBe(true)
    expect((await readJourney(db, id)).consent).toBe(false)
    await saveMarketing(db, id, false)
    expect(await readMarketing(db, id)).toBe(false)
    expect(await db.consent.count({ where: { userId: id } })).toBe(1)
  })
})

describe('preuves à usage unique', () => {
  it('code d\'identité : une fois, cinq essais, une seule session', async () => {
    const [mine, other] = [randomUUID(), randomUUID()]
    const code = await startIdentityCheck(redis, mine)
    expect(await consumeIdentityCode(redis, other, code)).toBe(false)
    expect(await consumeIdentityCode(redis, mine, code)).toBe(true)
    expect(await consumeIdentityCode(redis, mine, code)).toBe(false)

    const next = await startIdentityCheck(redis, mine)
    const wrong = String((Number(next) + 1) % 1_000_000).padStart(6, '0')
    for (let i = 0; i < 5; i++) await consumeIdentityCode(redis, mine, wrong)
    expect(await consumeIdentityCode(redis, mine, next)).toBe(false)
  })

  it('changement d\'adresse : une fois, dix minutes, ce compte seulement, la dernière demande', async () => {
    const [mine, other] = [randomUUID(), randomUUID()]
    const first = await startEmailChange(redis, mine, 'a@example.com')
    expect(await redis.pttl(`email-change:${mine}`)).toBeLessThanOrEqual(10 * 60_000)
    expect(JSON.stringify(await redis.hgetall(`email-change:${mine}`))).not.toContain('example.com')
    expect(await consumeEmailChange(redis, other, first)).toBeNull()
    const second = await startEmailChange(redis, mine, 'b@example.com')
    expect(await consumeEmailChange(redis, mine, first)).toBeNull()
    expect(await consumeEmailChange(redis, mine, second)).toBe('b@example.com')
    expect(await consumeEmailChange(redis, mine, second)).toBeNull()
  })

  it('une adresse déjà prise est refusée, et un appel pris sans compte suit la personne', async () => {
    const { mother } = await createFullAccount()
    const other = await createUser()
    expect(await changeEmail(db, mother.id, other.email)).toBe(false)
    expect(await db.discoveryCall.count({ where: { userId: mother.id } })).toBe(1)
    expect(await changeEmail(db, mother.id, `${randomUUID()}@example.com`)).toBe(true)
    expect(await db.discoveryCall.count({ where: { userId: mother.id } })).toBe(2)
  })
})

describe('appareils', () => {
  const open = (userId: string, device: 'iphone' | 'windows' = 'iphone') => createSession(redis, { userId, role: 'MOTHER', stage: 'full', device })

  it('liste, ferme un appareil précis, puis les autres', async () => {
    const [userId, stranger] = [randomUUID(), randomUUID()]
    const phone = await open(userId)
    const laptop = await open(userId, 'windows')
    const tablet = await open(userId)
    const foreign = await open(stranger)
    await createSession(redis, { userId, role: 'MOTHER', stage: 'verify' })

    const list = await listSessions(redis, userId, laptop.token)
    expect(list).toHaveLength(3)
    expect(list[0]).toEqual({ id: expect.stringMatching(/^[0-9a-f]{16}$/), device: 'windows', seenAt: expect.any(String), current: true })
    expect(sha256(laptop.token)).not.toContain(list[0]!.id)

    const [foreignSession] = await listSessions(redis, stranger, foreign.token)
    expect(await closeSessionById(redis, userId, foreignSession!.id)).toBe(false)
    expect(await readSession(redis, foreign.token)).not.toBeNull()

    const target = (await listSessions(redis, userId, phone.token))[0]!
    expect(await closeSessionById(redis, userId, target.id)).toBe(true)
    expect(await readSession(redis, phone.token)).toBeNull()
    expect(await readSession(redis, tablet.token)).not.toBeNull()

    await closeOtherSessions(redis, userId, laptop.token)
    expect(await listSessions(redis, userId, laptop.token)).toHaveLength(1)
    expect(await readSession(redis, tablet.token)).toBeNull()
  })

  it('une identité confirmée ne prolonge pas la durée totale', async () => {
    const userId = randomUUID()
    const expiresAt = Date.now() + 60_000
    const { token } = await createSession(redis, { userId, role: 'MOTHER', stage: 'full', expiresAt })
    expect((await readSession(redis, token))!.expiresAt).toBeLessThanOrEqual(expiresAt)
    expect(await redis.pttl(`session:${sha256(token)}`)).toBeLessThanOrEqual(60_000)
  })

  it('lire une session qu\'on vient de fermer ne la rouvre pas', async () => {
    for (let i = 0; i < 20; i++) {
      const userId = randomUUID()
      const { token } = await open(userId)
      await Promise.all([readSession(redis, token), closeOtherSessions(redis, userId, 'x'), readSession(redis, token)])
      expect(await readSession(redis, token)).toBeNull()
    }
  })
})

describe('export', () => {
  it('contient tout ce qui la concerne, rien d\'une autre personne, aucun secret', async () => {
    const { mother, doula, order } = await createFullAccount()
    const other = await createFullAccount()
    await db.order.update({ where: { id: order.id }, data: { providerMethodId: 'pm_SECRET', cardAcceptedAt: at(0) } })
    const { id: paymentId } = await db.payment.findFirstOrThrow({ where: { orderId: order.id } })
    await db.dispute.create({ data: { paymentId, providerDisputeId: `dp_SECRET_${randomUUID()}`, status: 'WON', amountCents: 500, currency: 'EUR' } })
    await db.user.update({ where: { id: doula.id }, data: { firstName: 'PrénomDeLaDoula' } })
    await db.doulaCalendar.updateMany({ data: { meetingUrl: 'https://visio.example/secret' } })
    await db.twoFactor.create({ data: { userId: mother.id, lastUsedStep: 0, encryptedSecret: 'SECRET-CHIFFRE', recoverySalt: 'SEL-SECRET', recoveryCodes: { create: { codeHash: `EMPREINTE-${randomUUID()}` } } } })

    const data = JSON.parse(JSON.stringify(await buildExport(db, mother.id, [])))
    expect(Object.keys(data)).toEqual(['aPropos', 'informations', 'dates', 'accords', 'securite', 'commandes', 'acces', 'programme', 'plans', 'rendezVousMedicaux', 'questionsPourMesAppels', 'presenceAuxAppels', 'enregistrementsDeMesAppels', 'messages', 'anciensMessagesPartages', 'messageDeLaSemaine', 'appareilsAvecNotifications', 'messagesHebdomadaires', 'appelsDecouverte'])
    expect(data.informations).toEqual({ prenom: 'Test', email: mother.email, langue: 'FR', pays: 'FR', fuseauHoraire: 'Europe/Paris', compteCreeLe: mother.createdAt.toISOString(), versionDesTextesAcceptes: null, textesAcceptesLe: null })
    expect(data.dates).toEqual({ datePrevue: '2027-01-11', dateDeNaissance: null, pauseDepuis: null, contactAccepteEnPause: null })
    expect(data.accords).toEqual([{ sujet: 'HEALTH_DATA', versionDuTexte: 'v1', donneLe: at(0).toISOString(), retireLe: null }])
    expect(data.securite).toMatchObject({ codesDeSecoursRestants: 1, appareilsConnectes: [] })
    expect(data.commandes[0]).toMatchObject({ total: 49000, devise: 'EUR', versionDesConditions: 'test', carteGardeeAccepteeLe: at(0).toISOString(), paiements: [{ montant: 49000, statut: 'PAID', remboursements: [{ montant: 1000 }], contestations: [{ montant: 500, statut: 'WON' }] }] })
    expect(data.acces[0]).toMatchObject({ rendezVousAchetes: 5, rendezVous: [{ debut: at(0).toISOString() }] })
    expect(data.messages.map((m: { de: string, texte: string }) => [m.de, m.texte])).toEqual([['moi', 'Question'], ['la doula', 'Réponse']])
    expect(data.rendezVousMedicaux).toMatchObject([{ type: 'Test', notes: 'Test', questions: [{ question: 'Test', reponse: 'Test' }], partages: [{ retireLe: null }] }])
    expect(data.plans).toMatchObject([{ reponses: [{ question: 'Une question ?', texte: 'Test' }], partages: [{ retireLe: null }] }])
    expect(data.programme).toHaveLength(1)
    expect(data.messagesHebdomadaires).toEqual([expect.objectContaining({ periode: 'POSTPARTUM', semaine: 3 })])
    expect(data.appelsDecouverte).toHaveLength(2)

    const text = JSON.stringify(data)
    for (const secret of ['SECRET', 'EMPREINTE', 'cus_', 'visio', 'PrénomDeLaDoula', doula.id, doula.email, mother.id, order.id, other.mother.id, other.mother.email]) {
      expect(text, secret).not.toContain(secret)
    }
  })
})
