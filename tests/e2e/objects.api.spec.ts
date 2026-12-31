import { randomBytes, randomUUID } from 'node:crypto'
import type { Ids, Other, Thing } from '../objects'
import { NO_OWNER, OBJECTS } from '../objects'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'
import { sealNote } from '../../server/utils/message-crypto'
import { createMessage, createOpenCohort, createPlan, createSoloOffer, createVisit, createUser, db, giveProgram } from '../db/factories'
import { createRecording } from '../db/rooms'
import type { Client } from './client'
import { loginDoula, loginMother, loginReviewer } from './client'
import { putPart, writeArticle, writeProfile } from './contents'
import { TEST_FILES } from './server'
import { expect, test } from './test'

// Un fichier écrit par ce test doit être celui que le serveur lit
process.env.FILES_DIR = TEST_FILES

const DAY = 86_400_000, after = (days: number) => new Date(Date.now() + days * DAY)

/** Une mère et sa doula, avec une ligne de tout ce qu'une autre pourrait vouloir. */
async function createVictims(admin: Client) {
  const her = await loginMother(), theirs = await loginDoula(), doulaId = theirs.user.id
  const { enrollment } = await giveProgram(her.user.id, { doulaId })
  await db.enrollment.update({ where: { id: enrollment.id }, data: { includedAppointments: 5 } })
  const appointment = await db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId, startsAt: after(3), endsAt: after(3.05) } })
  const message = await createMessage({ motherId: her.user.id, doulaId, senderId: her.user.id, text: 'TEMOIN' })
  await db.consent.create({ data: { userId: her.user.id, type: 'NOTEBOOK', textVersion: CONSENT_VERSIONS.NOTEBOOK, grantedAt: new Date() } })
  const plan = await createPlan(her.user.id, 'TEMOIN'), visit = await createVisit(her.user.id, 'TEMOIN')
  await db.notebookShare.createMany({ data: [{ planId: plan.id }, { visitId: visit.id }].map(item => ({ motherId: her.user.id, doulaId, enrollmentId: enrollment.id, ...item })) })
  const offer = await createSoloOffer()
  const order = await db.order.create({ data: { userId: her.user.id, offerId: offer.id, totalCents: 49000, currency: 'EUR', installmentCount: 3, status: 'PARTIALLY_PAID', termsVersion: 'test', termsAcceptedAt: new Date(), providerMethodId: `carte-${randomUUID()}` } })
  // Ensemble : la base vérifie que les échéances font le total
  await db.payment.createMany({ data: [
    { orderId: order.id, installmentNumber: 1, amountCents: 16334, currency: 'EUR', dueAt: after(-40), paidAt: after(-40), status: 'PAID' as const },
    { orderId: order.id, installmentNumber: 2, amountCents: 16333, currency: 'EUR', dueAt: after(-10), failedAt: after(-10), status: 'FAILED' as const },
    { orderId: order.id, installmentNumber: 3, amountCents: 16333, currency: 'EUR', dueAt: after(20), status: 'PENDING' as const },
  ] })
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id, status: 'FAILED' } })
  const call = await db.discoveryCall.create({ data: { doulaId, firstName: 'TEMOIN', email: `${randomUUID()}@example.com`, timezone: 'Europe/Paris', startsAt: after(-1), endsAt: new Date(after(-1).getTime() + 1_200_000), status: 'BOOKED' } })
  const cohort = await createOpenCohort({ doulaId }), session = await db.cohortSession.findFirstOrThrow({ where: { cohortId: cohort.id } })
  const template = await db.replyTemplate.create({ data: { doulaId, title: 'TEMOIN', body: 'TEMOIN' } })
  const exception = await db.availabilityException.create({ data: { doulaId, kind: 'BLOCKED', firstDay: after(20), lastDay: after(21) } })

  const profile = await writeProfile(theirs.client, { intro: 'TEMOIN' }), article = await writeArticle(admin, 'TEMOIN')
  for (const [client, id] of [[theirs.client, profile], [admin, article]] as const) expect((await client.send('POST', '/api/contents/submit', { id })).status).toBe(200)
  const [version, articleVersion] = await Promise.all([profile, article].map(async id => (await db.content.findUniqueOrThrow({ where: { id } })).submittedId!))
  const comment = (versionId: string) => db.contentComment.create({ data: { versionId, field: 'title', text: 'TEMOIN', authorId: randomUUID() } })
  const file = async (contentId: string) => (await db.contentFile.findFirstOrThrow({ where: { contentId } })).id
  const { sessions } = (await her.client.send('GET', '/api/account')).data as unknown as { sessions: { id: string }[] }

  const questionId = randomUUID()
  const question = await db.callQuestion.create({ data: { id: questionId, userId: her.user.id, appointmentId: appointment.id, sharedAt: new Date(), ...sealNote({ text: 'TEMOIN' }, { table: 'question', id: questionId, userId: her.user.id }) } })

  // Un vrai enregistrement, avec son fichier : seules elles deux l'ouvrent
  const recordingId = randomUUID(), room = await db.room.create({ data: { appointmentId: appointment.id, name: randomBytes(24).toString('base64url') } })
  const recording = await createRecording({ id: recordingId, roomId: room.id, motherId: her.user.id, doulaId }, 'TEMOIN')

  const ids: Ids = {
    appointment: appointment.id, message: message.id, doula: doulaId, plan: plan.id, visit: visit.id, order: order.id, payment: payment.id, enrollment: enrollment.id, call: call.id,
    cohort: cohort.id, session: session.id, template: template.id, exception: exception.id, offer: offer.id, profile, version: version!, file: await file(profile), comment: (await comment(version!)).id,
    article, articleVersion: articleVersion!, articleFile: await file(article), articleComment: (await comment(articleVersion!)).id, device: sessions[0]!.id, question: question.id, recording: recording.id,
  }
  const contentId = { in: [profile, article] }, motherId = her.user.id
  /** Tout ce qui leur appartient, tel que la base le garde. */
  const read = async () => JSON.stringify(await Promise.all([
    db.user.findMany({ where: { id: { in: [motherId, doulaId] } }, orderBy: { id: 'asc' } }), db.appointment.findMany({ where: { doulaId }, orderBy: { id: 'asc' } }), db.message.findMany({ where: { doulaId }, orderBy: { id: 'asc' } }),
    db.conversation.findMany({ where: { doulaId } }), db.messageShare.findMany({ where: { doulaId } }), db.plan.findMany({ where: { userId: motherId } }), db.medicalVisit.findMany({ where: { userId: motherId } }),
    db.notebookShare.findMany({ where: { doulaId }, orderBy: { id: 'asc' } }), db.enrollment.findMany({ where: { doulaId }, orderBy: { id: 'asc' } }), db.order.findMany({ where: { userId: motherId }, include: { payments: { include: { attempts: true }, orderBy: { id: 'asc' } }, cardChanges: true } }),
    db.discoveryCall.findMany({ where: { doulaId } }), db.proposal.findMany({ where: { callDoulaId: doulaId } }), db.cohortSession.findMany({ where: { cohortId: cohort.id }, orderBy: { id: 'asc' } }), db.replyTemplate.findMany({ where: { doulaId }, orderBy: { id: 'asc' } }),
    db.availabilityException.findMany({ where: { doulaId } }), db.content.findMany({ where: { id: contentId }, orderBy: { id: 'asc' } }), db.contentVersion.findMany({ where: { contentId }, include: { comments: true, reviews: true }, orderBy: { id: 'asc' } }),
    db.contentFile.findMany({ where: { contentId }, orderBy: { id: 'asc' } }), db.callQuestion.findMany({ where: { userId: motherId } }), db.recording.findMany({ where: { motherId } }), db.room.findMany({ where: { OR: [{ appointmentId: appointment.id }, { callId: call.id }, { sessionId: session.id }] }, include: { members: true } }),
  ]))
  return { her, theirs, ids, read }
}

test('le numéro d\'une autre répond comme un numéro inventé, sur chaque route, et ne change rien', async () => {
  test.setTimeout(180_000)
  const admin = (await loginDoula('ADMIN')).client, { her, theirs, ids, read } = await createVictims(admin)
  // Les curieuses ont, elles aussi, un vrai compte et de vraies données
  const mother = await loginMother(), doula = await loginDoula()
  await giveProgram(mother.user.id, { doulaId: doula.user.id })
  await db.consent.create({ data: { userId: mother.user.id, type: 'NOTEBOOK', textVersion: CONSENT_VERSIONS.NOTEBOOK, grantedAt: new Date() } })
  await giveProgram((await createUser()).id, { doulaId: doula.user.id })
  // Un article et un profil relèvent de la santé et de l'administration : le juriste n'y a rien à faire
  const people: Record<Other, Client> = { 'autre mère': mother.client, 'autre doula': doula.client, 'relecteur de l\'autre domaine': (await loginReviewer('LEGAL')).client }

  const invented = Object.fromEntries(Object.keys(ids).map(name => [name, name === 'device' ? randomBytes(8).toString('hex') : randomUUID()])) as Ids
  // Une offre en vente est publique : seul l'appel n'est pas à elle
  invented.offer = ids.offer
  // « now » est l'heure de la réponse : elle change à chaque demande
  const mask = (value: unknown) => (Object.keys(ids) as Thing[]).reduce((text, name) => text.replaceAll(ids[name], name).replaceAll(invented[name], name), (JSON.stringify(value) ?? '').replace(/"now":"[^"]+"/, ''))
  const call = async (client: Client, route: string, input: Record<string, unknown>) => {
    const [method, path] = route.split(' ') as [string, string]
    if (route === 'PUT /api/files/part') return { status: await putPart(client, String(input.id), Buffer.from('intrus')), data: '' }
    if (method === 'GET') return client.send(method, `${path}?${new URLSearchParams(input as Record<string, string>)}`)
    return client.send(method, path, input)
  }

  const before = await read()
  for (const [route, attacks] of Object.entries(OBJECTS)) {
    if (typeof attacks === 'string') {
      expect(NO_OWNER[attacks]).toBeTruthy()
      continue
    }
    for (const { by, with: pick } of attacks) {
      const label = `${route}, ${by}, ${JSON.stringify(pick(ids)).slice(0, 80)}`
      const real = await call(people[by], route, pick(ids)), fake = await call(people[by], route, pick(invented))
      // Une demande mal écrite ne prouverait rien
      expect(real.status, `${label} : demande refusée avant le contrôle`).not.toBe(400)
      expect([401, 500, 503], label).not.toContain(real.status)
      expect([real.status, mask(real.data)], label).toEqual([fake.status, mask(fake.data)])
      expect(JSON.stringify(real.data), label).not.toContain('TEMOIN')
      expect(await read(), `${label} : quelque chose a changé`).toBe(before)
    }
  }

  // Les vraies propriétaires, elles, lisent : les numéros étaient bons
  for (const [client, path] of [
    [her.client, `/api/mother/notebook/visits/detail?id=${ids.visit}`], [her.client, `/api/mother/notebook/sheet?id=${ids.plan}`], [theirs.client, `/api/doula/messages/thread?id=${ids.enrollment}`],
    [theirs.client, `/api/doula/clients/notebook?id=${ids.enrollment}`], [theirs.client, `/api/contents/detail?id=${ids.profile}`],
    [her.client, `/api/recordings/file?id=${ids.recording}`], [theirs.client, `/api/recordings/file?id=${ids.recording}`],
  ] as const) expect(JSON.stringify((await client.send('GET', path)).data), path).toContain('TEMOIN')
  expect((await her.client.send('GET', '/api/account')).status, 'sa session est toujours ouverte').toBe(200)
})
