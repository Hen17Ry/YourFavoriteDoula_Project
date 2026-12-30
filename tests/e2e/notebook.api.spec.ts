import { randomBytes, randomUUID } from 'node:crypto'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { CONSENT_VERSIONS } from '../../shared/utils/consents'
import { emptyDraft } from '../../shared/utils/notebook'
import { createPlan, createVisit, db, giveProgram, redis } from '../db/factories'
import { Client, dropMails, loginDoula, loginMother, loginReviewer, readMail } from './client'
import { startServer } from './server'
import { expect, test } from './test'

const DAY = 86_400_000, BOOK = '/api/mother/notebook', SECRET = 'SECRET-CARNET'
async function claire(client?: Client, doulaId?: string) {
  const mother = await loginMother(client), { enrollment, doulaId: doula } = await giveProgram(mother.user.id, { doulaId })
  expect((await mother.client.send('POST', `${BOOK}/consent`, { version: CONSENT_VERSIONS.NOTEBOOK })).status).toBe(200)
  return { ...mother, enrollment, doulaId: doula }
}
const answer = (text: string, more = {}) => ({ type: 'BIRTH', promptId: 'presence', number: 1, rev: null, draft: { ...emptyDraft(), text }, ...more })
const visit = { kind: SECRET, place: SECRET, when: { day: new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10), minute: 600 } }

test('une autre mère, une doula, l\'administrateur, le relecteur : la même réponse que pour rien', async () => {
  const her = await claire(), other = await claire(), plan = await createPlan(her.user.id, SECRET), saved = await createVisit(her.user.id, SECRET), none = randomUUID()
  const staff = [(await loginDoula()).client, (await loginDoula('ADMIN')).client, (await loginReviewer()).client]
  const calls = (id: string) => [
    ['GET', `/sheet?id=${id}`, undefined], ['GET', `/visits/detail?id=${id}`, undefined], ['POST', '/remove', { kind: 'plan', id }], ['POST', '/remove', { kind: 'visit', id }],
    ['PUT', '/share', { kind: 'plan', id, doulaId: other.doulaId, on: true }], ['PUT', '/visits/reminder', { id, channel: 'EMAIL', hours: 24 }], ['POST', '/visits/carry', { id, questions: [none] }],
    ['PUT', '/visits', { id, revision: none, when: null, body: { kind: 'x', place: '', notes: '', questions: [], tasks: [] } }],
  ] as const
  for (const id of [plan.id, saved.id]) for (const [index, [method, path, body]] of calls(id).entries()) {
    const theirs = await other.client.send(method, BOOK + path, body), nothing = await other.client.send(...calls(none)[index]!.map((part, at) => at === 1 ? BOOK + String(part) : part) as [string, string, unknown])
    expect(theirs.status, path).toBeGreaterThanOrEqual(404)
    expect([theirs.status, JSON.stringify(theirs.data).replaceAll(id, none)], path).toEqual([nothing.status, JSON.stringify(nothing.data)])
    for (const client of staff) expect((await client.send(method, BOOK + path, body)).status, path).toBe(403)
  }
  expect((await other.client.send('GET', `/espace/feuille/${plan.id}`)).status).toBe(404)
  expect((await other.client.send('GET', `/espace/rendez-vous/medicaux/${saved.id}`)).status).toBe(404)
  // Rien n'a bougé
  expect(await db.plan.findUnique({ where: { id: plan.id } })).toMatchObject({ sealed: plan.sealed })
  expect(await db.medicalVisit.findUnique({ where: { id: saved.id } })).toMatchObject({ sealed: saved.sealed, reminder: null })
})

test('partage : la doula lit, puis plus rien à la demande suivante, et l\'administrateur jamais', async () => {
  const doula = await loginDoula(), admin = await loginDoula('ADMIN'), other = await loginDoula(), her = await claire(undefined, doula.user.id)
  const { id } = (await her.client.send('PUT', `${BOOK}/answer`, answer(SECRET))).data as { id: string }, read = `/api/doula/clients/notebook?id=${her.enrollment.id}`
  expect(JSON.stringify((await doula.client.send('GET', read)).data)).not.toContain(SECRET)
  const share = (on: boolean, doulaId = doula.user.id) => her.client.send('PUT', `${BOOK}/share`, { kind: 'plan', id, doulaId, on })
  expect((await share(true, other.user.id)).status).toBe(409)
  expect((await share(true)).status).toBe(200)
  const seen = await doula.client.send('GET', read)
  expect([seen.status, seen.headers.get('cache-control')]).toEqual([200, 'no-store'])
  expect(JSON.stringify(seen.data)).toContain(SECRET)
  expect((await other.client.send('GET', read)).status).toBe(404)
  expect((await admin.client.send('GET', read)).status).toBe(403)
  expect((await share(false)).status).toBe(200)
  expect(JSON.stringify((await doula.client.send('GET', read)).data)).not.toContain(SECRET)
})

test('entrées refusées : autre site, champ en plus, texte trop long, mauvaise version de l\'accord', async () => {
  const her = await claire(), put = (body: unknown, headers = {}) => her.client.send('PUT', `${BOOK}/answer`, body, headers)
  expect((await put(answer('x'), { origin: 'https://exemple.fr' })).status).toBe(403)
  for (const body of [
    answer('x', { userId: randomUUID() }), answer('x', { type: 'AUTRE' }), answer('x', { promptId: '../x' }), answer('x'.repeat(4001)), answer('x', { draft: { ...emptyDraft(), people: [{ name: 'A', phone: 'javascript:1', role: '' }] } }),
    answer('x', { draft: { ...emptyDraft(), score: 3 } }),
  ]) expect((await put(body)).status).toBe(400)
  expect((await her.client.send('POST', `${BOOK}/consent`, { version: 'carnet-0' })).status).toBe(400)
  expect((await her.client.send('POST', `${BOOK}/visits`, { ...visit, when: { day: '2027-02-31', minute: 600 } })).status).toBe(400)
  // Une balise est gardée comme du texte
  const script = '<img src=x onerror=alert(1)>', kept = await put(answer(script))
  expect(kept.data).toMatchObject({ answer: { text: script } })
  expect(String((await her.client.send('GET', `/espace/feuille/${kept.data.id}`)).data)).not.toContain('<img src=x')
})

test('aucun mot dans la sortie du site, Redis, les e-mails, ni le cache ; mauvaise clé : 503, rien d\'écrit', async () => {
  const server = await startServer(3151), her = await claire(new Client(server.url))
  const { data } = await her.client.send('PUT', `${BOOK}/answer`, answer(SECRET))
  expect(data).toMatchObject({ answer: { text: SECRET } })
  const { id } = (await her.client.send('POST', `${BOOK}/visits`, visit)).data as { id: string }
  for (const path of [BOOK, `${BOOK}/plan?type=BIRTH`, `${BOOK}/visits`, `${BOOK}/visits/detail?id=${id}`, `${BOOK}/sheet?id=${id}`, '/espace/carnet', `/espace/rendez-vous/medicaux/${id}`, `/espace/feuille/${id}`]) {
    const { status, headers } = await her.client.send('GET', path)
    expect([status, headers.get('cache-control')], path).toEqual([200, 'no-store'])
  }
  expect((await her.client.send('PUT', `${BOOK}/visits/reminder`, { id, channel: 'EMAIL', hours: 24 })).status).toBe(200)
  await her.client.send('PUT', `${BOOK}/answer`, answer('autre'))
  // Le vrai worker envoie le rappel : on avance seulement son heure
  await db.medicalVisit.update({ where: { id }, data: { remindAt: new Date(Date.now() - 1000) } })
  const mail = await readMail(her.user.email, 900, mails.reminder.text)
  expect(mail).not.toBeNull()
  expect(mail!.text + mail!.html).not.toMatch(/SECRET|médical|carnet|rendez-vous/i)
  const kept: string[] = []
  for (const key of await redis.keys('*')) {
    const type = await redis.type(key)
    kept.push(key, type === 'hash' ? JSON.stringify(await redis.hgetall(key)) : type === 'string' ? await redis.get(key) ?? '' : '')
  }
  expect(kept.join()).not.toMatch(/SECRET/)
  server.stop()
  expect(server.output()).not.toMatch(/SECRET|@example/)

  const wrong = await startServer(3152, { MESSAGE_KEY: randomBytes(32).toString('base64'), MESSAGE_KEY_OLD: '' }), again = new Client(wrong.url)
  await again.login(her.user.email)
  for (const path of [BOOK, `${BOOK}/plan?type=BIRTH`, `${BOOK}/visits/detail?id=${id}`]) {
    const { status, data: refused } = await again.send('GET', path)
    expect(status, path).toBe(503)
    expect(JSON.stringify(refused)).not.toMatch(/SECRET|sealed|decrypt/)
  }
  const before = await db.medicalVisit.count({ where: { userId: her.user.id } })
  expect((await again.send('POST', `${BOOK}/visits`, visit)).status).toBe(503)
  expect(await db.medicalVisit.count({ where: { userId: her.user.id } })).toBe(before)
  expect((await again.send('GET', '/api/mother/overview')).status).toBe(200)
  wrong.stop()
  expect(wrong.output()).not.toMatch(/SECRET/)
  await dropMails(her.user.email)
})
