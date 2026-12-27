import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { changeRole, createAdmin, disableAdmin } from '../../server/utils/accounts'
import { sha256 } from '../../server/utils/crypto'
import { acceptInvitation, cancelInvitation, finishSetup, INVITATION_TTL, inviteDoula, isBookable, listClients, listDoulas, readClient, readCohort, resetDoulaFactor } from '../../server/utils/doulas'
import { getActiveRetention, readPrices, readSettings, saveCompanySettings, switchRetention } from '../../server/utils/settings'
import { listEvents, recordEvent } from '../../server/utils/journal'
import { updateOffer } from '../../server/utils/offers'
import { createSession, readSession } from '../../server/utils/sessions'
import { at, createCallDoula, createCohort, createEnrollment, createMessage, createOffer, createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const place = { country: 'CH', timezone: 'Europe/Zurich' }
const invite = async (email = `${randomUUID()}@example.com`, now = new Date()) => {
  const admin = await createUser('ADMIN')
  return { admin, email, result: await inviteDoula(db, { actorId: admin.id, firstName: 'Awa', email, ...place }, now) }
}
const invited = async (now = new Date()) => {
  const { result, ...rest } = await invite(undefined, now)
  if (result.status !== 'invited') throw new Error('Invitation refusée')
  return { ...rest, ...result }
}
const events = (targetId: string) => db.adminEvent.findMany({ where: { targetId }, orderBy: { id: 'asc' } })
const setup = { timezone: 'America/Toronto', hours: [{ weekday: 1, startMinute: 540, endMinute: 720, purpose: 'BOTH' as const }], meetingUrl: 'https://visio.example.com/a' }

describe('inviter une doula', () => {
  it('le lien sert une fois, puis elle règle tout avant d\'être réservable', async () => {
    const { token, doula, admin } = await invited()
    expect(await db.doulaInvitation.findUnique({ where: { doulaId: doula.id } })).toMatchObject({ tokenHash: sha256(token) })
    expect(await isBookable(db, doula.id)).toBe(false)

    // Dix clics au même moment : un seul passe
    const results = await Promise.all(Array.from({ length: 10 }, () => acceptInvitation(db, token)))
    expect(results.filter(Boolean)).toEqual([doula.id])
    expect(await acceptInvitation(db, token)).toBeNull()
    expect(await isBookable(db, doula.id)).toBe(false)

    expect(await finishSetup(db, doula.id, setup)).toBe(true)
    expect(await finishSetup(db, doula.id, setup)).toBe(false)
    expect(await isBookable(db, doula.id)).toBe(true)
    expect(await db.user.findUnique({ where: { id: doula.id } })).toMatchObject({ role: 'DOULA', staffStatus: 'ACTIVE', timezone: 'America/Toronto' })
    expect((await events(doula.id)).map(({ action, actorId }) => [action, actorId])).toEqual([['doula_invited', admin.id], ['doula_joined', doula.id], ['doula_ready', doula.id]])
  })

  it('refuse un lien expiré, remplacé, annulé ou inventé', async () => {
    const old = await invited(new Date(Date.now() - INVITATION_TTL - 1000))
    expect(await acceptInvitation(db, old.token)).toBeNull()
    // Un nouvel envoi remplace l'ancien lien
    const again = await inviteDoula(db, { actorId: old.admin.id, firstName: 'Awa', email: old.email, ...place })
    expect(await acceptInvitation(db, old.token)).toBeNull()
    expect(again).toMatchObject({ status: 'invited', doula: { id: old.doula.id } })

    expect(await cancelInvitation(db, old.admin.id, old.doula.id)).toBe(true)
    expect(await acceptInvitation(db, (again as { token: string }).token)).toBeNull()
    expect(await db.user.findUnique({ where: { id: old.doula.id } })).toBeNull()
    expect(await acceptInvitation(db, 'a'.repeat(43))).toBeNull()
  })

  it('refuse l\'adresse d\'une mère, d\'une doula active ou d\'un administrateur, sans rien changer', async () => {
    for (const role of ['MOTHER', 'DOULA', 'ADMIN'] as const) {
      const user = await createUser(role)
      expect((await invite(user.email)).result, role).toEqual({ status: 'known' })
      expect(await db.user.findUnique({ where: { id: user.id } })).toEqual(user)
    }
  })

  it('deux invitations en même temps pour la même adresse : un seul compte, un seul lien valable', async () => {
    const email = `${randomUUID()}@example.com`
    const results = await Promise.all([invite(email), invite(email)])
    expect(await db.user.count({ where: { email } })).toBe(1)
    const tokens = results.flatMap(({ result }) => result.status === 'invited' ? [result.token] : [])
    const accepted = []
    for (const token of tokens) accepted.push(await acceptInvitation(db, token))
    expect(accepted.filter(Boolean)).toHaveLength(1)
  })

  it('une doula désactivée revient par une nouvelle invitation, et confirme ses horaires avant de recevoir', async () => {
    const doula = await createCallDoula()
    await db.user.update({ where: { id: doula.id }, data: { staffStatus: 'DISABLED' } })
    const { result } = await invite(doula.email)
    expect(await acceptInvitation(db, (result as { token: string }).token)).toBe(doula.id)
    expect(await isBookable(db, doula.id)).toBe(false)
    expect(await finishSetup(db, doula.id, setup)).toBe(true)
    expect(await isBookable(db, doula.id)).toBe(true)
  })

  it('annuler l\'invitation d\'une ancienne doula garde son historique', async () => {
    const doula = await createCallDoula()
    await db.user.update({ where: { id: doula.id }, data: { staffStatus: 'DISABLED' } })
    const { admin } = await invite(doula.email)
    expect(await cancelInvitation(db, admin.id, doula.id)).toBe(true)
    expect(await db.user.findUnique({ where: { id: doula.id } })).toMatchObject({ staffStatus: 'DISABLED' })
    // Jamais sur une doula active
    expect(await cancelInvitation(db, admin.id, (await createUser('DOULA')).id)).toBe(false)
  })
})

describe('double authentification perdue', () => {
  const addFactor = (userId: string) => db.twoFactor.create({ data: { userId, encryptedSecret: 'v1.a.b.c', lastUsedStep: 0, recoverySalt: 'a'.repeat(22) } })
  it('celle d\'une doula se retire et ses sessions sont coupées ; jamais celle d\'une mère ou d\'un administrateur', async () => {
    const admin = await createUser('ADMIN')
    for (const [role, expected] of [['DOULA', true], ['MOTHER', false], ['ADMIN', false]] as const) {
      const user = await createUser(role)
      await addFactor(user.id)
      const { token } = await createSession(redis, { userId: user.id, role, stage: 'full', device: 'other' })
      expect(Boolean(await resetDoulaFactor(db, redis, admin.id, user.id)), role).toBe(expected)
      expect(await db.twoFactor.count({ where: { userId: user.id } }), role).toBe(expected ? 0 : 1)
      expect(Boolean(await readSession(redis, token)), role).toBe(!expected)
      expect(await events(user.id), role).toHaveLength(expected ? 1 : 0)
    }
  })
})

describe('rôles et états', () => {
  it('la base refuse une mère avec un état, ou une doula sans état', async () => {
    const mother = await createUser(), doula = await createUser('DOULA')
    await expect(db.user.update({ where: { id: mother.id }, data: { staffStatus: 'ACTIVE' } })).rejects.toThrow('users_staff_status_by_role')
    await expect(db.user.update({ where: { id: doula.id }, data: { staffStatus: null } })).rejects.toThrow('users_staff_status_by_role')
    await changeRole(db, redis, mother.id, 'DOULA')
    expect(await db.user.findUnique({ where: { id: mother.id } })).toMatchObject({ role: 'DOULA', staffStatus: 'ACTIVE' })
    expect(await isBookable(db, mother.id)).toBe(false)
  })

  it('un administrateur se crée une fois, avec une adresse libre', async () => {
    const email = `${randomUUID()}@example.com`
    const id = await createAdmin(db, { email, firstName: 'Sofia' })
    expect(await db.user.findUnique({ where: { id: id! } })).toMatchObject({ role: 'ADMIN', staffStatus: 'ACTIVE' })
    expect(await createAdmin(db, { email, firstName: 'Sofia' })).toBeNull()
    expect(await createAdmin(db, { email: (await createUser()).email, firstName: 'Sofia' })).toBeNull()
    expect(await events(id!)).toMatchObject([{ action: 'admin_created', actorId: null }])
  })

  it('le dernier administrateur actif ne peut ni partir, ni changer de rôle, ni être effacé', async () => {
    // Dans une transaction annulée ensuite : les autres tests gardent leurs administrateurs
    const alone = (work: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0], id: string) => Promise<unknown>) => db.$transaction(async (tx) => {
      // Un autre fichier de tests pourrait créer un administrateur au même moment : personne n'écrit pendant ce temps
      await tx.$executeRaw`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`
      const { id } = await tx.user.create({ data: { email: `${randomUUID()}@example.com`, firstName: 'Seul', role: 'ADMIN', staffStatus: 'ACTIVE', ...place } })
      await tx.user.updateMany({ where: { role: 'ADMIN', id: { not: id } }, data: { staffStatus: 'DISABLED' } })
      await work(tx, id)
      throw new Error('accepté')
    })
    await expect(alone((tx, id) => tx.user.update({ where: { id }, data: { staffStatus: 'DISABLED' } }))).rejects.toThrow('last_active_admin')
    await expect(alone((tx, id) => tx.user.update({ where: { id }, data: { role: 'DOULA' } }))).rejects.toThrow('last_active_admin')
    await expect(alone((tx, id) => tx.user.delete({ where: { id } }))).rejects.toThrow('last_active_admin')
  })

  it('retirer un administrateur coupe ses sessions', async () => {
    await createUser('ADMIN')
    const admin = await createUser('ADMIN')
    const { token } = await createSession(redis, { userId: admin.id, role: 'ADMIN', stage: 'full', device: 'other' })
    expect(await disableAdmin(db, redis, admin.email)).toBe('done')
    expect(await readSession(redis, token)).toBeNull()
    expect(await disableAdmin(db, redis, admin.email)).toBe('unknown')
  })
})

describe('chaque doula chez elle', () => {
  it('ne lit que ses clientes et ses groupes', async () => {
    const mine = await createEnrollment(), theirs = await createEnrollment()
    const cohort = await createCohort()
    await db.cohort.update({ where: { id: cohort.id }, data: { endsAt: at(9000) } })
    expect((await listClients(db, mine.doula.id)).clients.map(({ id }) => id)).toEqual([mine.enrollment.id])
    expect(await readClient(db, mine.doula.id, mine.enrollment.id)).toMatchObject({ firstName: 'Test', remaining: 5 })
    expect(await readClient(db, mine.doula.id, theirs.enrollment.id)).toBeNull()
    expect(await readCohort(db, cohort.doulaId, cohort.id)).toMatchObject({ name: 'Test' })
    expect(await readCohort(db, mine.doula.id, cohort.id)).toBeNull()
  })

  it('un message n\'est écrit que par la mère ou la doula de cet échange', async () => {
    const { mother, doula } = await createEnrollment()
    const other = await createUser('DOULA')
    const message = (senderId: string) => createMessage({ motherId: mother.id, doulaId: doula.id, senderId })
    await message(mother.id)
    await message(doula.id)
    await expect(message(other.id)).rejects.toThrow('messages_sender_in_conversation')
  })

  it('compte l\'activité de chacune', async () => {
    const { doula } = await createEnrollment()
    const [line] = await listDoulas(db, new Date(), doula.id)
    expect(line).toMatchObject({ status: 'ACTIVE', missing: 'twoFactor', clients: 1, cohorts: 0, upcomingCalls: 0 })
  })
})

describe('journal', () => {
  it('se lit, mais ne se modifie pas et ne s\'efface pas', async () => {
    const admin = await createUser('ADMIN'), doula = await createUser('DOULA')
    await recordEvent(db, { actorId: admin.id, action: 'doula_invited', targetId: doula.id })
    const [event] = await events(doula.id)
    await expect(db.adminEvent.update({ where: { id: event!.id }, data: { actorId: null } })).rejects.toThrow('admin_events_append_only')
    await expect(db.adminEvent.delete({ where: { id: event!.id } })).rejects.toThrow('admin_events_append_only')
    await expect(db.$executeRaw`TRUNCATE admin_events`).rejects.toThrow('admin_events_append_only')
    expect((await listEvents(db)).events.find(({ id }) => id === event!.id)).toMatchObject({ actor: 'Test', target: 'Test', byServer: false })
  })

  it('ne donne jamais le prénom d\'une mère', async () => {
    const mother = await createUser()
    await recordEvent(db, { actorId: null, action: 'call_cancelled', targetId: mother.id })
    const [event] = await events(mother.id)
    expect((await listEvents(db)).events.find(({ id }) => id === event!.id)).toMatchObject({ target: null, byServer: true })
  })
})

describe('offres et réglages', () => {
  it('un nouveau prix ne change ni un achat passé, ni une inscription', async () => {
    const admin = await createUser('ADMIN')
    const { mother, enrollment, offer } = await createEnrollment()
    const order = await db.order.create({ data: { userId: mother.id, offerId: offer.id, totalCents: 49000, currency: 'EUR', termsVersion: 'v1', termsAcceptedAt: at(0) } })
    expect(await updateOffer(db, admin.id, offer.id, { priceCents: 59000, includedAppointments: 9, accessMonths: 3, isActive: false })).toBe(true)
    expect(await db.order.findUnique({ where: { id: order.id } })).toEqual(order)
    expect(await db.enrollment.findUnique({ where: { id: enrollment.id } })).toEqual(enrollment)
    expect((await events(offer.id))[0]!.details).toMatchObject({ changes: { priceCents: [49000, 59000] } })
    expect(await updateOffer(db, admin.id, randomUUID(), { priceCents: 1, includedAppointments: 0, accessMonths: 1, isActive: true })).toBe(false)
    expect((await createOffer()).priceCents).toBe(49000)
  })

  it('la suppression automatique demande une durée, un nom et une date passée', async () => {
    const admin = await createUser('ADMIN')
    const before = await readSettings(db)
    const state = (patch: object) => getActiveRetention({ ...before, callRetentionDays: 400, retentionReviewedBy: null, retentionReviewedOn: null, retentionEnabledAt: new Date(), ...patch })
    expect(state({})).toBeNull()
    expect(state({ retentionReviewedBy: 'Me Durand', retentionReviewedOn: '2999-01-01' })).toBeNull()
    expect(state({ retentionReviewedBy: 'Me Durand', retentionReviewedOn: '2026-01-01' })).toBe(400)
    expect(state({ retentionReviewedBy: 'Me Durand', retentionReviewedOn: '2026-01-01', retentionEnabledAt: null }), 'remplir un nom et une date ne suffit pas').toBeNull()
    await expect(saveCompanySettings(db, admin.id, { callRetentionDays: 5 })).rejects.toThrow('settings_retention_range')
    await expect(saveCompanySettings(db, admin.id, { callRetentionDays: 400, retentionReviewedBy: 'Me Durand' })).rejects.toThrow('settings_retention_review')
    expect(await readSettings(db)).toEqual(before)

    // L'activation est un geste à part, avec le nombre d'appels affiché ; changer la durée l'arrête
    expect(await switchRetention(db, admin.id, 0)).toBe('invalid')
    await saveCompanySettings(db, admin.id, { callRetentionDays: 3000, retentionReviewedBy: 'Me Durand', retentionReviewedOn: '2026-01-01' })
    expect(getActiveRetention(await readSettings(db))).toBeNull()
    expect(await switchRetention(db, admin.id, 7)).toBe('changed')
    expect(await switchRetention(db, admin.id, 0)).toBe('done')
    expect(getActiveRetention(await readSettings(db))).toBe(3000)
    await saveCompanySettings(db, admin.id, { callRetentionDays: 2999 })
    expect(getActiveRetention(await readSettings(db))).toBeNull()
    expect(await switchRetention(db, admin.id, 0)).toBe('done')
    expect(await switchRetention(db, admin.id, null)).toBe('done')
    expect(getActiveRetention(await readSettings(db))).toBeNull()
    expect((await db.adminEvent.findMany({ where: { actorId: admin.id, action: { startsWith: 'retention_' } }, orderBy: { id: 'asc' } })).map(({ action }) => action)).toEqual(['retention_enabled', 'retention_enabled', 'retention_disabled'])
    await saveCompanySettings(db, admin.id, { callRetentionDays: null, retentionReviewedBy: null, retentionReviewedOn: null })
  })

  it('les prix publics sont ceux des offres ouvertes, jamais une offre fermée ou gratuite', async () => {
    const { group, solo } = await readPrices(db)
    const open = await db.offer.findMany({ where: { isActive: true } })
    if (group) expect(open.map(({ priceCents }) => priceCents)).toContain(group.amount)
    if (solo) expect(open.map(({ priceCents }) => priceCents)).toContain(solo.amount)
    await createOffer('GROUP')
    expect(await readPrices(db)).toEqual({ group, solo })
  })
})
