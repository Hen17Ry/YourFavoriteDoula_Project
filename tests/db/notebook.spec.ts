import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { saveJourney } from '../../server/utils/account'
import { reassignClient } from '../../server/utils/departure'
import { buildExport } from '../../server/utils/export'
import type { SealedMail } from '../../server/utils/mail'
import { acceptNotebook, eraseNotebook, readNotebook, readPlan, readSharedNotebook, readSheet, removeItem, saveAnswer, shareItem, suggestNotebook } from '../../server/utils/notebook'
import { PLAN_KEYS, readPlanContent } from '../../server/utils/notebook-contents'
import { pauseJourney, resumeJourney } from '../../server/utils/pause'
import { deliverReminder, findDueReminders } from '../../server/utils/visit-reminders'
import { askTeam, carryQuestions, createVisit as addVisit, getRemindAt, readVisit, readVisits, saveVisit, setReminder } from '../../server/utils/visits'
import type { Draft, VisitBody } from '../../shared/utils/notebook'
import { emptyDraft } from '../../shared/utils/notebook'
import { createCallDoula, createUser, db, disconnect, giveProgram, redis } from './factories'

afterAll(disconnect)

const DAY = 86_400_000, HOUR = 3_600_000, now = new Date()
const later = (ms: number) => new Date(now.getTime() + ms)
async function mother({ accepted = true, ...access }: { accepted?: boolean } & Parameters<typeof giveProgram>[1] = {}) {
  const user = await createUser(), { doulaId, enrollment } = await giveProgram(user.id, access)
  if (accepted) await acceptNotebook(db, user.id)
  return { id: user.id, email: user.email, doulaId, enrollmentId: enrollment.id }
}
const say = (text: string): Draft => ({ ...emptyDraft(), text })
const version = async () => (await readPlanContent(db, 'BIRTH'))!.number
const answer = async (userId: string, draft: Draft, rev: string | null = null, promptId = 'presence') => saveAnswer(db, userId, { type: 'BIRTH', promptId, number: await version(), rev, draft })
async function planOf(userId: string, text = 'Mon texte') {
  const result = await answer(userId, say(text))
  if (result.status !== 'done') throw new Error(result.status)
  return { id: result.id!, rev: result.answer!.rev }
}
async function visitOf(userId: string, change: Partial<VisitBody> = {}, day: string | null = '2027-06-10') {
  const added = await addVisit(db, userId, { kind: 'Échographie', place: 'Un lieu', when: day ? { day, minute: 600 } : null })
  if (added.status !== 'done') throw new Error(added.status)
  const visit = (await readVisit(db, userId, added.id))!
  const saved = await saveVisit(db, userId, { id: added.id, revision: visit.revision, when: day ? { day, minute: 600 } : null, body: { ...visit.body, ...change } })
  if (saved.status !== 'done') throw new Error(saved.status)
  return { id: added.id, revision: saved.revision }
}
const question = (text: string, state: 'todo' | 'asked' = 'todo') => ({ id: randomUUID(), text, state, answer: '' })

describe('écrire', () => {
  it('sans accord, rien ne s\'écrit ; sans accompagnement, rien ne commence, mais ce qui existe reste à elle', async () => {
    const none = await mother({ accepted: false })
    expect(await answer(none.id, say('x'))).toEqual({ status: 'consent' })
    expect(await addVisit(db, none.id, { kind: '', place: '', when: null })).toEqual({ status: 'consent' })
    const free = await createUser()
    await acceptNotebook(db, free.id)
    expect(await answer(free.id, say('x'))).toEqual({ status: 'closed' })
    const her = await mother(), { rev } = await planOf(her.id)
    await db.enrollment.updateMany({ where: { userId: her.id }, data: { status: 'ENDED' } })
    expect(await answer(her.id, say('Encore à moi'), rev)).toMatchObject({ status: 'done', answer: { text: 'Encore à moi' } })
    expect((await readPlan(db, her.id, 'BIRTH')).answers).toHaveLength(1)
  })

  it.each(['GROUP', 'INDIVIDUAL'] as const)('ouvert à la formule %s', async (type) => {
    const her = await mother({ type })
    expect(await readNotebook(db, her.id)).toMatchObject({ accepted: true, canStart: true })
    await planOf(her.id)
  })

  it('la base ne contient aucun mot lisible, ni la question ni la réponse', async () => {
    const her = await mother()
    await planOf(her.id, 'Un souvenir difficile')
    await visitOf(her.id, { notes: 'Un souvenir difficile' })
    const rows = JSON.stringify([await db.plan.findMany({ where: { userId: her.id } }), await db.medicalVisit.findMany({ where: { userId: her.id } })])
    expect(rows).not.toMatch(/souvenir|difficile|Échographie|Un lieu|près de toi|presence/)
    expect(await db.plan.findFirst({ where: { userId: her.id } })).toMatchObject({ sealed: expect.stringMatching(/^v1\./) })
  })

  it('deux onglets : la seconde écriture ne remplace rien et reçoit l\'autre version', async () => {
    const her = await mother(), { rev } = await planOf(her.id)
    const [a, b] = await Promise.all([answer(her.id, say('Onglet A'), rev), answer(her.id, say('Onglet B'), rev)])
    expect([a.status, b.status].sort()).toEqual(['conflict', 'done'])
    const kept = (await readPlan(db, her.id, 'BIRTH')).answers[0]!, lost = a.status === 'conflict' ? a : b
    expect(lost).toMatchObject({ status: 'conflict', current: { text: kept.text, rev: kept.rev } })
    // Le réseau répète la même écriture : elle est acceptée, sans rien changer
    expect(await answer(her.id, say(kept.text), rev)).toMatchObject({ status: 'done', answer: { rev: kept.rev } })
    // Deux questions différentes ne se gênent pas
    expect(await answer(her.id, say('Autre'), null, 'savoir')).toMatchObject({ status: 'done' })
    const visit = await visitOf(her.id), body = (await readVisit(db, her.id, visit.id))!.body, when = { day: '2027-06-10', minute: 600 }
    const saves = await Promise.all(['A', 'B'].map(notes => saveVisit(db, her.id, { ...visit, when, body: { ...body, notes } })))
    expect(saves.map(({ status }) => status).sort()).toEqual(['conflict', 'done'])
  })

  it('une réponse vidée disparaît, un choix inconnu est refusé', async () => {
    const her = await mother(), { rev } = await planOf(her.id)
    expect(await answer(her.id, emptyDraft(), rev)).toMatchObject({ status: 'done', answer: null })
    expect((await readPlan(db, her.id, 'BIRTH')).answers).toEqual([])
    expect(await answer(her.id, { ...emptyDraft(), picks: ['Un choix inventé'] }, null, 'douleur')).toEqual({ status: 'invalid' })
    expect(await answer(her.id, { ...emptyDraft(), picks: ['Je souhaite une péridurale', 'Je voudrais décider le moment venu'] }, null, 'douleur')).toEqual({ status: 'invalid' })
    expect(await answer(her.id, say('x'), null, 'inconnue')).toEqual({ status: 'changed' })
  })
})

it('la question gardée avec la réponse est celle qu\'elle a lue', async () => {
  const her = await mother(), number = await version()
  await planOf(her.id)
  expect((await readPlan(db, her.id, 'BIRTH')).answers).toMatchObject([{ number, prompt: 'Qui aimeriez-vous avoir près de vous\u00A0?', theme: 'Les personnes présentes' }])
  // Une version qui n'a jamais été montrée ne compte pas
  expect(await saveAnswer(db, her.id, { type: 'BIRTH', promptId: 'savoir', number: 9999, rev: null, draft: say('x') })).toEqual({ status: 'changed' })
  // Des brouillons, dans le domaine santé : rien n'est approuvé d'avance
  expect(await db.content.count({ where: { key: { in: Object.values(PLAN_KEYS) }, domain: 'HEALTH', submittedId: null, publishedId: null } })).toBe(2)
})

describe('ce qui est à une autre', () => {
  it('répond comme ce qui n\'existe pas', async () => {
    const a = await mother(), b = await mother(), plan = await planOf(a.id), visit = await visitOf(a.id), none = randomUUID()
    for (const id of [plan.id, visit.id, none]) {
      expect(await readSheet(db, b.id, id)).toBeNull()
      expect(await readVisit(db, b.id, id)).toBeNull()
      expect(await removeItem(db, b.id, 'plan', id)).toBe(false)
      expect(await removeItem(db, b.id, 'visit', id)).toBe(false)
      expect(await shareItem(db, b.id, { kind: 'plan', id, doulaId: b.doulaId, on: true })).toBe('unknown')
      expect(await setReminder(db, b.id, { id, channel: 'EMAIL', hours: 24 })).toBe('unknown')
      expect(await carryQuestions(db, b.id, { id, questions: [none] })).toEqual({ status: 'unknown' })
      expect(await saveVisit(db, b.id, { id, revision: none, when: null, body: { kind: '', place: '', notes: '', questions: [], tasks: [] } })).toEqual({ status: 'conflict', current: null })
    }
    expect((await readVisits(db, b.id)).visits).toEqual([])
    expect(await db.plan.count({ where: { userId: a.id } })).toBe(1)
  })
})

describe('partager avec sa doula', () => {
  it('rien par défaut, puis un élément à la fois, et l\'arrêt compte tout de suite', async () => {
    const her = await mother(), plan = await planOf(her.id), visit = await visitOf(her.id)
    const seen = () => readSharedNotebook(db, her.doulaId, her.enrollmentId)
    expect(await seen()).toMatchObject({ plans: [], visits: [] })
    expect(await shareItem(db, her.id, { kind: 'plan', id: plan.id, doulaId: her.doulaId, on: true })).toBe('done')
    expect(await shareItem(db, her.id, { kind: 'plan', id: plan.id, doulaId: her.doulaId, on: true })).toBe('same')
    expect(await seen()).toMatchObject({ plans: [{ id: plan.id, answers: [{ text: 'Mon texte' }] }], visits: [] })
    expect(await shareItem(db, her.id, { kind: 'visit', id: visit.id, doulaId: her.doulaId, on: true })).toBe('done')
    expect((await seen())!.visits).toHaveLength(1)
    expect(await shareItem(db, her.id, { kind: 'plan', id: plan.id, doulaId: her.doulaId, on: false })).toBe('done')
    expect(await seen()).toMatchObject({ plans: [], visits: [{ id: visit.id }] })
    // Daté, gardé, sans contenu
    expect(await db.notebookShare.findMany({ where: { planId: plan.id } })).toMatchObject([{ grantedAt: expect.any(Date), withdrawnAt: expect.any(Date) }])
  })

  it('une autre doula, même avec le bon numéro, ne lit rien', async () => {
    const her = await mother(), other = await mother(), plan = await planOf(her.id)
    await shareItem(db, her.id, { kind: 'plan', id: plan.id, doulaId: her.doulaId, on: true })
    expect(await readSharedNotebook(db, other.doulaId, her.enrollmentId)).toBeNull()
    expect(await readSharedNotebook(db, her.doulaId, other.enrollmentId)).toBeNull()
    expect(await shareItem(db, her.id, { kind: 'plan', id: plan.id, doulaId: other.doulaId, on: true })).toBe('changed')
  })

  it('la doula change : le partage s\'arrête, la nouvelle ne lit rien, et un retour ne le rouvre pas', async () => {
    const admin = await createUser('ADMIN'), next = await createCallDoula(), her = await mother(), plan = await planOf(her.id)
    await shareItem(db, her.id, { kind: 'plan', id: plan.id, doulaId: her.doulaId, on: true })
    const move = (doulaId: string) => reassignClient(db, redis, admin.id, her.enrollmentId, doulaId, [])
    expect(await move(next.id)).toBe('done')
    expect(await readSharedNotebook(db, her.doulaId, her.enrollmentId)).toBeNull()
    expect(await readSharedNotebook(db, next.id, her.enrollmentId)).toMatchObject({ plans: [] })
    expect((await readPlan(db, her.id, 'BIRTH')).share).toMatchObject({ doula: { id: next.id }, since: null })
    await db.enrollment.update({ where: { id: her.enrollmentId }, data: { doulaId: her.doulaId } })
    expect(await readSharedNotebook(db, her.doulaId, her.enrollmentId)).toMatchObject({ plans: [] })
  })
})

describe('les questions d\'un rendez-vous', () => {
  it('« à demander à mon équipe » : ajoutées seulement quand elle le demande, sans doublon', async () => {
    const her = await mother()
    await answer(her.id, { ...emptyDraft(), state: 'ask' }, null, 'soulager')
    expect((await readVisits(db, her.id)).visits).toEqual([])
    const first = await askTeam(db, her.id, { type: 'BIRTH', promptIds: ['soulager', 'presence'] })
    expect(first).toMatchObject({ status: 'done', isNew: true, added: 1 })
    expect(await askTeam(db, her.id, { type: 'BIRTH', promptIds: ['soulager'] })).toMatchObject({ isNew: false, added: 0 })
    const { visits } = await readVisits(db, her.id)
    expect(visits).toMatchObject([{ startsAt: null, open: 1 }])
  })

  it('une question non posée passe au rendez-vous suivant, et reste notée ici', async () => {
    const her = await mother(), kept = question('Déjà posée', 'asked'), moved = question('À reporter')
    const past = await visitOf(her.id, { questions: [kept, moved] }, '2026-12-01'), next = await visitOf(her.id)
    expect(await carryQuestions(db, her.id, { id: past.id, questions: [kept.id, moved.id] })).toEqual({ status: 'done', id: next.id, isNew: false, added: 1 })
    expect((await readVisit(db, her.id, next.id))!.body.questions).toMatchObject([{ text: 'À reporter', state: 'todo' }])
    expect((await readVisit(db, her.id, past.id))!.body.questions).toMatchObject([{ state: 'asked' }, { text: 'À reporter', state: 'moved' }])
    expect(await carryQuestions(db, her.id, { id: past.id, questions: [moved.id] })).toEqual({ status: 'unknown' })
  })
})

describe('rappel d\'un rendez-vous', () => {
  const run = (id: string, at: Date, { mails = [] as SealedMail[], push = async () => false } = {}) => deliverReminder(db, id, { mail: async mail => void mails.push(mail), push }, 'https://site.example', at)
  async function soon(channel: 'EMAIL' | 'WEB_PUSH' = 'EMAIL') {
    const her = await mother(), visit = await visitOf(her.id)
    const startsAt = (await readVisit(db, her.id, visit.id))!.startsAt!
    expect(await setReminder(db, her.id, { id: visit.id, channel, hours: 24 })).toBe('done')
    return { her, visit, startsAt, due: new Date(startsAt.getTime() - DAY + 60_000) }
  }

  it('à l\'heure de la montre, même quand l\'heure change dans la nuit', () => {
    // 28 mars 2027 : une heure de moins à Paris. 14 mars 2027 : à Toronto
    expect(getRemindAt(new Date('2027-03-28T08:00:00Z'), 24, 'Europe/Paris').toISOString()).toBe('2027-03-27T09:00:00.000Z')
    expect(getRemindAt(new Date('2027-03-14T14:00:00Z'), 24, 'America/Toronto').toISOString()).toBe('2027-03-13T15:00:00.000Z')
    expect(getRemindAt(new Date('2027-10-31T09:00:00Z'), 48, 'Europe/Paris').toISOString()).toBe('2027-10-29T08:00:00.000Z')
    expect(getRemindAt(new Date('2027-03-28T08:00:00Z'), 2, 'Europe/Paris').toISOString()).toBe('2027-03-28T06:00:00.000Z')
  })

  it('le fuseau est celui du jour où elle l\'a noté', async () => {
    const her = await mother()
    await db.user.update({ where: { id: her.id }, data: { timezone: 'America/Toronto' } })
    const { id } = await visitOf(her.id)
    await db.user.update({ where: { id: her.id }, data: { timezone: 'Europe/Paris' } })
    expect(await readVisit(db, her.id, id)).toMatchObject({ startsAt: new Date('2027-06-10T14:00:00Z'), timezone: 'America/Toronto', day: '2027-06-10', minute: 600 })
  })

  it('éteint au départ ; une seule fois, même avec cinq processus, et un texte qui ne dit rien', async () => {
    const quiet = await mother(), silent = await visitOf(quiet.id)
    expect(await run(silent.id, new Date('2027-06-10T07:00:00Z'))).toBe('skipped')
    const { visit, due, her } = await soon(), mails: SealedMail[] = []
    expect((await findDueReminders(db, due)).map(({ id }) => id)).toContain(visit.id)
    const results = await Promise.all(Array.from({ length: 5 }, () => run(visit.id, due, { mails })))
    expect(results.filter(result => result === 'sent')).toHaveLength(1)
    expect(mails).toHaveLength(1)
    expect([mails[0]!.to, mails[0]!.subject]).toEqual([her.email, 'Vous avez un rappel dans YourFavoriteDoula'])
    expect(mails[0]!.text + mails[0]!.html).not.toMatch(/Échographie|Un lieu|médical|rendez-vous|10 juin|10 h|carnet/i)
  })

  it('par notification, puis par e-mail si aucun appareil ne répond', async () => {
    const one = await soon('WEB_PUSH'), two = await soon('WEB_PUSH'), mails: SealedMail[] = []
    expect(await run(one.visit.id, one.due, { mails, push: async () => true })).toBe('sent')
    expect(mails).toHaveLength(0)
    expect(await run(two.visit.id, two.due, { mails })).toBe('sent')
    expect(mails).toHaveLength(1)
  })

  it('une nouvelle date déplace le rappel, l\'enlever l\'éteint, et l\'heure passée est refusée', async () => {
    const { her, visit } = await soon(), read = async () => (await readVisit(db, her.id, visit.id))!
    const { body } = await read(), save = async (when: { day: string, minute: number } | null) => saveVisit(db, her.id, { id: visit.id, revision: (await read()).revision, when, body })
    expect(await save({ day: '2027-06-20', minute: 600 })).toMatchObject({ status: 'done', reminderOff: false })
    expect(await read()).toMatchObject({ reminder: 'EMAIL', remindAt: new Date('2027-06-19T08:00:00Z') })
    expect(await save(null)).toMatchObject({ status: 'done', reminderOff: true })
    expect(await read()).toMatchObject({ startsAt: null, reminder: null, remindAt: null })
    expect(await setReminder(db, her.id, { id: visit.id, channel: 'EMAIL', hours: 24 })).toBe('date')
    await db.medicalVisit.update({ where: { id: visit.id }, data: { startsAt: later(HOUR) } })
    expect(await setReminder(db, her.id, { id: visit.id, channel: 'EMAIL', hours: 2 })).toBe('late')
  })

  it('la pause éteint tout ; à la reprise rien ne part, et elle rallume ce qu\'elle veut', async () => {
    const { her, visit, due } = await soon()
    await pauseJourney(db, her.id, true)
    expect(await run(visit.id, due)).toBe('skipped')
    expect(await setReminder(db, her.id, { id: visit.id, channel: 'EMAIL', hours: 24 })).toBe('paused')
    expect(await suggestNotebook(db, her.id)).toBeNull()
    // Ses textes sont toujours là
    expect((await readVisit(db, her.id, visit.id))!.body.kind).toBe('Échographie')
    await resumeJourney(db, her.id)
    expect(await run(visit.id, due)).toBe('skipped')
    expect(await readVisit(db, her.id, visit.id)).toMatchObject({ reminder: null, reminderStopped: true })
    expect(await setReminder(db, her.id, { id: visit.id, channel: 'EMAIL', hours: 24 })).toBe('done')
    expect(await run(visit.id, due)).toBe('sent')
  })
})

it('une seule idée à la fois, et jamais le plan de naissance après la date prévue', async () => {
  const her = await mother()
  expect(await suggestNotebook(db, her.id)).toMatchObject({ kind: 'birth' })
  await saveJourney(db, her.id, { dueDate: later(-3 * DAY).toISOString().slice(0, 10), birthDate: null }, true)
  expect(await suggestNotebook(db, her.id)).toMatchObject({ kind: 'after' })
  const near = await visitOf(her.id)
  await db.medicalVisit.update({ where: { id: near.id }, data: { startsAt: later(2 * DAY) } })
  expect(await suggestNotebook(db, her.id)).toMatchObject({ kind: 'visit', id: near.id })
})

it('accord retiré dans un onglet pendant que l\'autre écrit : rien ne survit, quel que soit l\'ordre', async () => {
  for (let round = 0; round < 8; round++) {
    const her = await mother(), { rev } = await planOf(her.id)
    const results = await Promise.all([answer(her.id, say('Écrit pendant le retrait'), rev), eraseNotebook(db, her.id), addVisit(db, her.id, { kind: 'Un suivi', place: '', when: null }), eraseNotebook(db, her.id)])
    expect(results[0].status).toMatch(/^(done|consent)$/)
    expect([await db.plan.count({ where: { userId: her.id } }), await db.medicalVisit.count({ where: { userId: her.id } })]).toEqual([0, 0])
    expect(await db.consent.count({ where: { userId: her.id, type: 'NOTEBOOK', withdrawnAt: null } })).toBe(0)
  }
})

it('l\'export dit tout, et retirer son accord efface tout', async () => {
  const her = await mother(), plan = await planOf(her.id, 'Dans le fichier')
  await visitOf(her.id, { questions: [question('Ma question')] })
  await shareItem(db, her.id, { kind: 'plan', id: plan.id, doulaId: her.doulaId, on: true })
  const text = JSON.stringify(await buildExport(db, her.id, []))
  for (const word of ['Dans le fichier', 'Qui aimeriez-vous avoir près de vous\u00A0?', 'Ma question', 'Échographie', 'Un lieu']) expect(text).toContain(word)
  await eraseNotebook(db, her.id)
  expect([await db.plan.count({ where: { userId: her.id } }), await db.medicalVisit.count({ where: { userId: her.id } }), await db.notebookShare.count({ where: { motherId: her.id } })]).toEqual([0, 0, 0])
  expect(await answer(her.id, say('x'))).toEqual({ status: 'consent' })
})
