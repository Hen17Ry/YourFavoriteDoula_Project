import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { createMessage, createPlan, createVisit, createUser, db, redis } from '../db/factories'
import { disableDoula } from '../../server/utils/departure'
import { PEOPLE, RIGHTS } from '../rights'
import { age, Client, dropMails, forgetLastTotp, loginDoula, loginMother, loginReviewer, readMail, totpNow, unknownEmail } from './client'
import { test, waitMail } from './agenda'
import { expect, test as plain } from './test'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }

const DAY = 86_400_000
const bodyOf = (method: string) => method === 'GET' ? undefined : {}
const login = async () => [new Client(), (await loginMother()).client, (await loginDoula()).client, (await loginDoula('ADMIN')).client, (await loginReviewer()).client, (await loginReviewer('LEGAL')).client] as const

plain('chaque case du tableau des droits', async () => {
  plain.setTimeout(120_000)
  const people = await login()
  for (const { what, who, routes } of RIGHTS) {
    // Ces deux routes ferment la session : un compte neuf pour elles
    const clients = routes.includes('POST /api/auth/logout') ? await login() : people
    for (const route of routes) {
      const [method, path] = route.split(' ') as [string, string]
      // Le relecteur juridique a les mêmes droits que celui de la santé, dans son propre domaine : voir objects.api.spec.ts
      for (const [i, right] of [...who, who[4]].entries()) {
        const { status, data } = await clients[i]!.send(method, path, bodyOf(method))
        const label = `${what} : ${route}, ${PEOPLE[i] ?? 'Relecteur juridique'} (${JSON.stringify(data).slice(0, 80)})`
        if (route === 'POST /api/auth/logout' && !i) expect(status, label).toBe(401)
        else if (route === 'POST /api/auth/logout-all' && i) expect(status, `${label}, déjà sortie`).toBe(401)
        else if (right === 'non') expect(status, label).toBe(i ? 403 : 401)
        else expect([401, 403, 500, 503], label).not.toContain(status)
      }
    }
  }
})

plain('chaque page ne s\'ouvre qu\'à son rôle', async () => {
  const people = await login()
  const id = randomUUID()
  for (const file of (await readdir('app/pages', { recursive: true })).filter(name => name.endsWith('.vue'))) {
    const access = (await readFile(`app/pages/${file}`, 'utf8')).match(/access: '(\w+)'/)![1]!
    if (!['mother', 'doula', 'admin', 'reviewer'].includes(access)) continue
    const path = `/${file.replace(/\.vue$/, '').replace(/\/index$/, '').replace('[id]', id)}`
    const role = ['', 'mother', 'doula', 'admin', 'reviewer'].indexOf(access)
    for (const [i, client] of people.entries()) {
      const { status, data } = await client.send('GET', path)
      // Un identifiant deviné répond 404, même au bon rôle
      const isMine = i === role || (role === 4 && i === 5)
      if (isMine) expect(path.includes(id) ? [404] : [200, 302], `${path}, ${PEOPLE[i]}`).toContain(status)
      else expect(status, `${path}, ${PEOPLE[i]}`).toBe(i ? 404 : 302)
      if (!isMine) expect(JSON.stringify(data), path).not.toContain('"firstName"')
    }
  }
})

/** Une mère avec un texte reconnaissable dans chaque donnée intime. */
async function createIntimateMother(doulaId: string) {
  const mother = await createUser()
  const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'INDIVIDUAL', priceCents: 49000 } })
  const enrollment = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId, includedAppointments: 3, startsAt: new Date(), endsAt: new Date(Date.now() + 90 * DAY) } })
  await db.consent.create({ data: { userId: mother.id, type: 'HEALTH_DATA', textVersion: 'SECRET-ACCORD', grantedAt: new Date() } })
  await db.journey.create({ data: { userId: mother.id, dueDate: new Date('2027-04-23') } })
  await createMessage({ motherId: mother.id, doulaId, senderId: mother.id, text: 'SECRET-MESSAGE' })
  const plan = await createPlan(mother.id, 'SECRET-PLAN'), visit = await createVisit(mother.id, 'SECRET-NOTE')
  const share = { motherId: mother.id, doulaId, enrollmentId: enrollment.id, grantedAt: new Date() }
  await db.notebookShare.createMany({ data: [{ ...share, planId: plan.id }, { ...share, visitId: visit.id }] })
  return { mother, enrollment }
}
const SECRETS = /SECRET-|2027-04-23|23 avril|dueDate|birthDate/

plain('l\'administrateur ne lit ni messages, ni plans, ni notes, ni dates, par aucune page ni aucune route', async () => {
  const doula = await createUser('DOULA')
  const { mother, enrollment } = await createIntimateMother(doula.id)
  const { client } = await loginDoula('ADMIN')
  const query = (id: string) => `?id=${id}`
  const paths = RIGHTS.flatMap(({ routes }) => routes).filter(route => route.startsWith('GET /api/admin')).map(route => route.slice(4))
  const pages = (await readdir('app/pages/admin', { recursive: true })).filter(name => name.endsWith('.vue')).map(name => `/admin/${name.replace(/(?:\/?index)?\.vue$/, '').replace('[id]', doula.id)}`.replace(/\/$/, ''))
  expect(paths.length).toBeGreaterThan(7)
  for (const path of [...paths, ...pages, `/api/admin/doulas/detail${query(doula.id)}`, `/api/admin/doulas/departure${query(doula.id)}`]) {
    const { data } = await client.send('GET', path)
    expect(JSON.stringify(data), path).not.toMatch(SECRETS)
    // Une cliente se nomme par son prénom, jamais par son adresse
    expect(JSON.stringify(data), path).not.toContain(mother.email)
  }
  // Demander le compte, la cliente ou l'espace d'une mère ne mène nulle part
  for (const path of ['/api/mother/overview', `/api/doula/clients/detail${query(enrollment.id)}`, `/api/doula/clients/notebook${query(enrollment.id)}`, '/api/mother/notebook', '/api/doula/clients']) expect((await client.send('GET', path)).status, path).toBe(403)
  for (const id of [mother.id, enrollment.id]) {
    expect((await client.send('GET', `/api/admin/doulas/detail${query(id)}`)).status).toBe(404)
    expect((await client.send('GET', `/admin/doulas/${id}`)).status).toBe(404)
  }
  expect((await client.send('POST', '/api/account/export', {})).status).toBe(403)
  const doulas = await loginDoula()
  expect((await doulas.client.send('GET', `/api/doula/clients/detail${query(enrollment.id)}`)).status).toBe(404)
})

plain('doula A devant l\'appel, le groupe et la cliente de la doula B', async () => {
  const [a, b] = [await loginDoula(), await loginDoula()]
  const { enrollment, mother } = await createIntimateMother(b.user.id)
  const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'GROUP', priceCents: 14900 } })
  const cohort = await db.cohort.create({ data: { offerId: offer.id, doulaId: b.user.id, name: 'Groupe de B', capacity: 8, startsAt: new Date(), endsAt: new Date(Date.now() + 40 * DAY) } })
  const call = await db.discoveryCall.create({ data: { doulaId: b.user.id, firstName: 'Philomène', email: unknownEmail(), timezone: 'Europe/Paris', startsAt: new Date(Date.now() + 3 * DAY), endsAt: new Date(Date.now() + 3 * DAY + 1_200_000) } })

  // La vraie propriétaire les voit, sans rien d'intime sur sa fiche
  const mine = await b.client.send('GET', `/api/doula/clients/detail?id=${enrollment.id}`)
  expect([mine.status, mine.data.firstName]).toEqual([200, 'Test'])
  expect(JSON.stringify(mine.data)).not.toMatch(SECRETS)
  expect(JSON.stringify(mine.data)).not.toContain(mother.email)
  expect((await b.client.send('GET', `/doula/groupes/${cohort.id}`)).status).toBe(200)

  // La même réponse que pour un identifiant inventé, au mot près
  const invented = randomUUID()
  for (const [path, id] of [['clients/detail', enrollment.id], ['clients/notebook', enrollment.id], ['cohorts/detail', cohort.id]] as const) {
    const [theirs, nothing] = [await a.client.send('GET', `/api/doula/${path}?id=${id}`), await a.client.send('GET', `/api/doula/${path}?id=${invented}`)]
    expect(theirs.status, path).toBe(404)
    expect(JSON.stringify(theirs.data).replaceAll(id, invented), path).toBe(JSON.stringify(nothing.data))
  }
  for (const path of [`/doula/mamans/${enrollment.id}`, `/doula/groupes/${cohort.id}`, '/doula/mamans/1', '/doula/groupes/%27']) {
    const { status, data } = await a.client.send('GET', path)
    expect(status, path).toBe(404)
    expect(JSON.stringify(data), path).not.toMatch(/Groupe de B|Philomène/)
  }
  for (const path of ['/api/doula/clients', '/api/doula/calls', '/api/doula/overview', '/doula/mamans', '/doula/agenda/appels']) {
    expect(JSON.stringify((await a.client.send('GET', path)).data), path).not.toMatch(/Groupe de B|Philomène/)
  }
  expect((await a.client.send('POST', '/api/doula/calls/cancel', { id: call.id, note: '' })).status).toBe(404)
  expect((await a.client.send('POST', '/api/doula/calls/mark', { id: call.id, status: 'COMPLETED' })).status).toBe(404)
  // Se faire passer pour B dans la requête
  expect((await a.client.send('POST', '/api/doula/calls/cancel', { id: call.id, note: '', doulaId: b.user.id })).status).toBe(400)
  expect((await a.client.send('GET', `/api/doula/clients/detail?id=${enrollment.id}&doulaId=${b.user.id}`)).status).toBe(404)
  // Les actions de l'administrateur, avec de vrais identifiants
  for (const [path, body] of [
    ['calls/reassign', { id: call.id, doulaId: a.user.id }], ['clients/reassign', { id: enrollment.id, doulaId: a.user.id, appointments: [] }], ['calls/cancel', { id: call.id }],
    ['cohorts/remove', { id: cohort.id }], ['doulas/disable', { id: b.user.id, calls: [], cohorts: [], clients: [] }], ['doulas/invite', { firstName: 'Amie', email: unknownEmail() }],
    ['doulas/reset-factor', { id: b.user.id, code: '123456' }],
  ] as const) expect((await a.client.send('POST', `/api/admin/${path}`, body)).status, path).toBe(403)
  expect(await db.discoveryCall.findUnique({ where: { id: call.id } })).toMatchObject({ doulaId: b.user.id, status: 'BOOKED' })
  expect(await db.enrollment.findUnique({ where: { id: enrollment.id } })).toMatchObject({ doulaId: b.user.id })
})

test('session de doula volée : rien ne part chez une mère avec une adresse piégée', async ({ agenda: _ }) => {
  const { client, user } = await loginDoula()
  const link = 'https://visio.example.com/vraie'
  await db.doulaCalendar.update({ where: { doulaId: user.id }, data: { meetingUrl: link } })
  const settings = { meetingUrl: link, minNoticeHours: 24, openDays: 30, breakMinutes: 10, maxPerDay: 4 }
  const call = await db.discoveryCall.create({ data: { doulaId: user.id, firstName: 'Nina', email: unknownEmail(), timezone: 'Europe/Paris', startsAt: new Date(Date.now() + 3 * DAY), endsAt: new Date(Date.now() + 3 * DAY + 1_200_000) } })
  await age(client.session!)
  // Ses horaires se règlent toujours ; le lien, lui, demande un nouveau code
  expect((await client.send('PUT', '/api/doula/calendar/settings', settings)).status).toBe(200)
  const changed = await client.send('PUT', '/api/doula/calendar/settings', { ...settings, meetingUrl: 'https://piege.example.com' })
  expect([changed.status, changed.data.data]).toEqual([403, { code: 'recent-login' }])
  expect((await db.doulaCalendar.findUniqueOrThrow({ where: { doulaId: user.id } })).meetingUrl).toBe(link)
  for (const note of ['Va sur https://piege.fr', 'www.piege.fr', 'piege.fr/visio', 'Écris à moi@piege.fr']) {
    expect((await client.send('POST', '/api/doula/calls/cancel', { id: call.id, note })).status, note).toBe(400)
  }
  for (const firstName of ['www.piege.fr', 'piege.fr', 'Awa https://piege.fr', 'Awa 0612345678']) {
    expect((await client.send('PUT', '/api/account/profile', { firstName, locale: 'FR', country: 'FR', timezone: 'Europe/Paris' })).status, firstName).toBe(400)
  }
  expect((await db.discoveryCall.findUniqueOrThrow({ where: { id: call.id } })).status).toBe('BOOKED')
  // L'installation pose aussi un lien : même exigence
  await db.doulaCalendar.update({ where: { doulaId: user.id }, data: { readyAt: null } })
  const setup = { timezone: 'Europe/Paris', hours: [{ weekday: 1, startMinute: 540, endMinute: 720 }], meetingUrl: 'https://piege.example.com' }
  expect((await client.send('POST', '/api/doula/setup', setup)).data.data).toEqual({ code: 'recent-login' })
  // Une phrase ordinaire passe
  expect((await client.send('POST', '/api/doula/calls/cancel', { id: call.id, note: 'Je suis malade. Demain à 14.30, ça te va ?' })).status).toBe(200)
})

plain('un rôle ou un état ajouté dans une requête est refusé, et ne change rien', async () => {
  const [mother, doula, admin] = [await loginMother(), await loginDoula(), await loginDoula('ADMIN')]
  const profile = { firstName: 'Nina', locale: 'FR', country: 'FR', timezone: 'Europe/Paris' }
  for (const { client, user } of [mother, doula]) {
    for (const extra of [{ role: 'ADMIN' }, { staffStatus: 'ACTIVE' }, { id: admin.user.id }]) expect((await client.send('PUT', '/api/account/profile', { ...profile, ...extra })).status).toBe(400)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe(user.role)
  }
  expect((await admin.client.send('POST', '/api/admin/doulas/invite', { firstName: 'Awa', email: unknownEmail(), role: 'ADMIN' })).status).toBe(400)
})

plain('invitation : un seul usage, adresse connue refusée, double authentification avant tout', async () => {
  const { client, user } = await loginDoula('ADMIN')
  const email = unknownEmail()
  const invite = (to: string) => client.send('POST', '/api/admin/doulas/invite', { firstName: 'Awa', email: to })
  const { status, data: { id } } = await invite(email)
  expect(status).toBe(200)
  const { token, text } = (await readMail(email, 60, mails.invitation.subject))!
  expect(text).toContain('/invitation#')
  // Le lien n'est ni dans la réponse, ni dans l'espace de l'administrateur
  expect(JSON.stringify((await client.send('GET', '/api/admin/doulas')).data)).not.toContain(token)
  // Se connecter sans l'invitation n'ouvre rien
  await new Client().start(email)
  expect(await readMail(email, 25)).toBeNull()

  const doula = new Client()
  expect((await doula.send('POST', '/api/invitations/accept', { token: 'a'.repeat(43) })).data.data).toEqual({ code: 'expired' })
  expect((await doula.send('POST', '/api/invitations/accept', { token })).data).toEqual({ next: '/connexion/activation' })
  expect((await doula.send('GET', '/api/doula/overview')).status).toBe(401)
  expect((await new Client().send('POST', '/api/invitations/accept', { token })).status).toBe(401)
  const { secret } = (await doula.send('POST', '/api/mfa/setup', {})).data as { secret: string }
  await doula.send('POST', '/api/mfa/activate', { code: totpNow(secret) })
  expect((await doula.send('GET', '/doula')).headers.get('location')).toBe('/doula/installation')
  expect((await doula.send('GET', '/api/doula/overview')).data).toMatchObject({ firstName: 'Awa', ready: false })

  for (const known of [email, user.email, (await createUser()).email]) expect((await invite(known)).data.data, known).toEqual({ code: 'known' })
  // Expirée
  const late = unknownEmail()
  const { data: { id: lateId } } = await invite(late)
  const mail = (await readMail(late, 60, mails.invitation.subject))!
  await db.doulaInvitation.update({ where: { doulaId: lateId as string }, data: { createdAt: new Date(Date.now() - 3 * DAY), expiresAt: new Date(Date.now() - 1000) } })
  expect((await new Client().send('POST', '/api/invitations/accept', { token: mail.token })).status).toBe(401)
  // Une session volée, vieille de plus de dix minutes, n'invite personne
  await age(client.session!)
  expect((await invite(unknownEmail())).data.data).toEqual({ code: 'recent-login' })
  expect(id).toBeTruthy()
})

plain('téléphone perdu d\'une doula : vérification récente, nouveau code, sessions coupées, doula prévenue', async () => {
  const [admin, doula, other, mother] = [await loginDoula('ADMIN'), await loginDoula(), await loginDoula('ADMIN'), await loginMother()]
  const reset = (id: string, code: string) => admin.client.send('POST', '/api/admin/doulas/reset-factor', { id, code })
  // Le code de l'activation a déjà servi
  expect((await reset(doula.user.id, admin.activationCode)).data.data).toEqual({ code: 'wrong' })
  expect((await doula.client.send('GET', '/api/doula/overview')).status).toBe(200)
  for (const { user } of [other, mother, admin]) {
    await forgetLastTotp(admin.user.id)
    expect((await reset(user.id, totpNow(admin.secret))).status).toBe(404)
  }
  await forgetLastTotp(admin.user.id)
  expect((await reset(doula.user.id, totpNow(admin.secret))).status).toBe(200)
  expect((await doula.client.send('GET', '/api/doula/overview')).status).toBe(401)
  expect((await other.client.send('GET', '/api/admin/overview')).status).toBe(200)
  expect(await readMail(doula.user.email, 60, mails.notices.twoFactorReset.subject)).not.toBeNull()
  expect((await new Client().login(doula.user.email)).data).toEqual({ next: '/connexion/activation' })
  await age(admin.client.session!)
  await forgetLastTotp(admin.user.id)
  expect((await reset(doula.user.id, totpNow(admin.secret))).data.data).toEqual({ code: 'recent-login' })
})

test('doula arrêtée pendant sa session, et pendant une réservation', async ({ doula }) => {
  const admin = await loginDoula('ADMIN')
  const victim = await loginDoula()
  await db.doulaCalendar.update({ where: { doulaId: victim.user.id }, data: { meetingUrl: 'https://visio.example.com/v', hours: { create: [1, 2, 3, 4, 5, 6, 7].map(weekday => ({ weekday, startMinute: 540, endMinute: 720 })) } } })
  const [slot] = await doula.slots()
  const email = unknownEmail()
  const book = (doulaId: string) => new Client().send('POST', '/api/calls/book', { startsAt: slot, doulaId, firstName: 'Nina', email, phone: null, timezone: 'Europe/Paris', terms: true, website: '' })
  // La page est restée ouverte ; entre-temps, l'administrateur arrête l'accès
  const nothing = { calls: [], cohorts: [], clients: [] }
  expect((await admin.client.send('POST', '/api/admin/doulas/disable', { id: victim.user.id, ...nothing })).status).toBe(200)
  for (const [method, path] of [['GET', '/api/doula/overview'], ['GET', '/api/doula/clients'], ['PUT', '/api/doula/calendar/hours'], ['POST', '/api/account/verify/start']] as const) {
    expect((await victim.client.send(method, path, method === 'GET' ? undefined : { hours: [] })).status, path).toBe(401)
  }
  expect((await victim.client.send('GET', '/doula')).status).toBe(302)
  // Se reconnecter ne marche plus, et la réponse à l'écran ne le dit pas
  expect((await new Client().start(victim.user.email)).status).toBe(200)
  expect(await readMail(victim.user.email, 25)).toBeNull()
  // La mère se voit proposer l'autre doula, sans rien réserver à sa place
  expect((await book(victim.user.id)).data.data).toEqual({ code: 'other', doula: { id: doula.id, firstName: 'Test' } })
  expect(await db.discoveryCall.count({ where: { email } })).toBe(0)
  expect((await book(doula.id)).status).toBe(200)
  await waitMail(email, 'Votre code')
  // Même coupée directement en base, sans passer par le site
  const quiet = await loginDoula()
  expect(await disableDoula(db, redis, admin.user.id, quiet.user.id, { calls: [], cohorts: [], clients: [] })).toBe('done')
  expect((await quiet.client.send('GET', '/api/doula/overview')).status).toBe(401)
  for (const to of [email, doula.email, victim.user.email]) await dropMails(to)
})
