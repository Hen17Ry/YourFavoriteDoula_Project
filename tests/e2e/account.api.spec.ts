import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { createUser, db, redis } from '../db/factories'
import { createFullAccount } from '../db/full-account'
import { startServer } from './server'
import { age, Client, dropMails, forgetLastTotp, forgetPace, loginDoula, loginMother, readMail, totpNow, unknownEmail, wrongCode } from './client'

const { subject: changeSubject } = mails.emailChange
const notice = (to: string, name: 'emailChanged' | 'twoFactorEnabled' | 'twoFactorDisabled' | 'recoveryCodeUsed') => readMail(to, 60, mails.notices[name].subject)
const profile = { firstName: 'Nina', locale: 'EN', country: 'BJ', timezone: 'Africa/Porto-Novo' }
const dates = { dueDate: new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10), birthDate: null }
const code = ({ data }: { data: { data?: { code: string } } }) => data.data?.code

/** Mère connectée, avec son application active. */
async function loginWithApp() {
  const { client, user } = await loginMother()
  const { secret } = (await client.send('POST', '/api/mfa/setup', {})).data as { secret: string }
  const activated = await client.send('POST', '/api/mfa/activate', { code: totpNow(secret) })
  await forgetLastTotp(user.id)
  return { client, user, secret, recoveryCodes: (activated.data as { recoveryCodes: string[] }).recoveryCodes }
}

test('chaque compte n\'agit que sur lui-même, et seulement sur les champs prévus', async () => {
  const [a, b] = [await loginMother(), await loginMother()]
  const before = await db.user.findUniqueOrThrow({ where: { id: b.user.id } })
  for (const extra of [{ role: 'DOULA' }, { userId: b.user.id }, { id: b.user.id }, { email: 'x@example.com' }, { stripeCustomerId: 'cus_x' }]) {
    expect((await a.client.send('PUT', '/api/account/profile', { ...profile, ...extra })).status, JSON.stringify(extra)).toBe(400)
    expect((await a.client.send('PUT', '/api/account/journey', { ...dates, consent: 'sante-4', weekly: true, ...extra })).status).toBe(400)
  }
  expect((await a.client.send('PUT', '/api/account/profile', `{"firstName":"A","locale":"FR","country":"FR","timezone":"UTC","__proto__":{"role":"DOULA"}}`)).status).toBe(400)
  expect(await db.user.findUniqueOrThrow({ where: { id: a.user.id } })).toEqual(a.user)

  expect((await a.client.send('PUT', `/api/account/profile?userId=${b.user.id}`, profile, { 'x-user-id': b.user.id })).status).toBe(200)
  expect(await db.user.findUniqueOrThrow({ where: { id: a.user.id } })).toMatchObject(profile)
  expect(await db.user.findUniqueOrThrow({ where: { id: b.user.id } })).toEqual(before)
  const seen = await a.client.send('GET', `/api/account?userId=${b.user.id}`)
  expect(seen.data).toMatchObject({ profile, email: a.user.email })
  expect(JSON.stringify(seen.data)).not.toContain(b.user.email)
  expect(JSON.stringify(seen.data)).not.toContain(a.user.id)
  expect(seen.headers.get('cache-control')).toBe('no-store')

  // L'appareil d'une autre : même réponse que s'il n'existait pas, et il reste ouvert.
  const [theirs] = (await b.client.send('GET', '/api/account')).data.sessions as { id: string }[]
  expect((await a.client.send('POST', '/api/account/sessions/close', { id: theirs!.id })).data).toEqual({ ok: true })
  expect((await b.client.send('GET', '/api/account')).status).toBe(200)
})

test('informations : fuseau, pays, langue et prénom contrôlés', async () => {
  const { client } = await loginMother()
  for (const bad of [{ timezone: 'Europe/Pariss' }, { timezone: '+02:00' }, { timezone: '' }, { country: 'XX' }, { country: 'fr' }, { locale: 'DE' }, { firstName: '  ' }, { firstName: 'a'.repeat(51) }, { firstName: 'A\nBcc: x' }, { firstName: '<b>A</b>' }]) {
    const refused = await client.send('PUT', '/api/account/profile', { ...profile, ...bad })
    expect([refused.status, code(refused)], JSON.stringify(bad)).toEqual([400, 'invalid'])
  }
  expect((await client.send('PUT', '/api/account/profile', { ...profile, firstName: ' Anne-Élodie N’Dour ' })).status).toBe(200)
  expect((await client.send('GET', '/api/account')).data.profile).toMatchObject({ firstName: 'Anne-Élodie N’Dour' })
})

test('dates : refusées sans accord, effacées au retrait, historique gardé', async () => {
  const { client, user } = await loginMother()
  const refused = await client.send('PUT', '/api/account/journey', dates)
  expect([refused.status, code(refused)]).toEqual([403, 'consent'])
  for (const bad of [{ consent: 'sante-0' }, { consent: true }, { dueDate: '1990-01-01' }, { dueDate: '2027-02-30' }, { birthDate: '2090-01-01' }]) {
    expect((await client.send('PUT', '/api/account/journey', { ...dates, consent: 'sante-4', weekly: true, ...bad })).status, JSON.stringify(bad)).toBe(400)
  }
  expect(await db.journey.count({ where: { userId: user.id } })).toBe(0)
  expect((await client.send('GET', '/api/mother/overview')).status).toBe(200)

  expect((await client.send('PUT', '/api/account/journey', { ...dates, consent: 'sante-4', weekly: true })).status).toBe(200)
  expect((await client.send('GET', '/api/account')).data.mother).toEqual({
    journey: { consent: true, ...dates }, marketing: false,
    // L'accord parle du message de la semaine : il part par e-mail, jusqu'à un autre choix
    weekly: { choice: 'EMAIL', weekday: 2, moment: 'MORNING' }, pushKey: expect.any(String),
  })
  expect((await client.send('DELETE', '/api/account/journey')).status).toBe(200)
  expect((await client.send('GET', '/api/account')).data.mother).toMatchObject({ journey: { consent: false, dueDate: null, birthDate: null } })
  expect(await db.consent.findMany({ where: { userId: user.id } })).toEqual([expect.objectContaining({ type: 'HEALTH_DATA', withdrawnAt: expect.any(Date) })])
})

test('la doula n\'a ni dates, ni accords, ni suppression, et garde sa double authentification', async () => {
  const { client, secret, user } = await loginDoula()
  await forgetLastTotp(user.id)
  expect((await client.send('GET', '/api/account')).data).toMatchObject({ mother: null, twoFactor: { enabled: true, required: true } })
  for (const [method, path, body] of [
    ['PUT', '/api/account/journey', dates], ['DELETE', '/api/account/journey', undefined], ['PUT', '/api/account/marketing', { accepts: true, version: 'informations-2' }],
    ['POST', '/api/account/export', {}], ['POST', '/api/account/delete', { confirmation: 'supprimer' }], ['POST', '/api/mfa/disable', { code: totpNow(secret) }],
  ] as const) {
    const refused = await client.send(method, path, body)
    expect([refused.status, code(refused)], path).toEqual([403, 'role'])
  }
  expect(await db.twoFactor.count({ where: { userId: user.id } })).toBe(1)
  expect((await client.send('PUT', '/api/account/profile', profile)).status).toBe(200)
})

test('actions sensibles : refusées après dix minutes, puis acceptées avec un code', async () => {
  const { client, user } = await loginMother()
  await age(client.session!, 9)
  expect((await client.send('POST', '/api/account/export', {})).status).toBe(200)
  await age(client.session!)
  for (const [path, body] of [['export', {}], ['email', { email: unknownEmail() }], ['delete', { confirmation: 'supprimer' }]] as const) {
    const refused = await client.send('POST', `/api/account/${path}`, body)
    expect([refused.status, code(refused)], path).toEqual([403, 'recent-login'])
  }
  for (const path of ['/api/mfa/setup', '/api/mfa/activate', '/api/mfa/disable']) {
    expect(code(await client.send('POST', path, { code: '000000' })), path).toBe('recent-login')
  }

  expect((await client.send('POST', '/api/account/verify/start', {})).data).toEqual({ method: 'email' })
  const mail = (await readMail(user.email, 60, mails.identity.subject))!
  expect(mail.link).toBe('')
  expect(code(await client.send('POST', '/api/account/verify', { code: wrongCode(mail.code) }))).toBe('wrong')
  // Le code n'ouvre rien ailleurs : ni comme code de connexion, ni dans une autre session.
  expect((await client.code(mail.code)).status).toBe(401)
  const elsewhere = new Client()
  await elsewhere.login(user.email)
  expect(code(await elsewhere.send('POST', '/api/account/verify', { code: mail.code }))).toBe('wrong')

  const old = client.session
  expect((await client.send('POST', '/api/account/verify', { code: mail.code })).status).toBe(200)
  expect(client.session).not.toBe(old)
  expect((await new Client().send('GET', '/api/account', undefined, { cookie: `__Host-session=${old}` })).status).toBe(401)
  expect((await client.send('POST', '/api/account/export', {})).status).toBe(200)
})

test('avec l\'application active, l\'e-mail ne suffit plus pour confirmer son identité', async () => {
  const { client, user, secret, recoveryCodes } = await loginWithApp()
  expect((await notice(user.email, 'twoFactorEnabled'))!.text).not.toContain(secret)
  await age(client.session!)
  expect((await client.send('POST', '/api/account/verify/start', {})).data).toEqual({ method: 'app' })
  expect(await readMail(user.email, 10, mails.identity.subject)).toBeNull()
  expect(code(await client.send('POST', '/api/account/verify', { code: '000000' }))).toBe('wrong')
  expect((await client.send('POST', '/api/account/verify', { code: totpNow(secret) })).status).toBe(200)
  await age(client.session!)
  expect((await client.send('POST', '/api/account/verify', { recoveryCode: recoveryCodes[0] })).status).toBe(200)
  expect(await notice(user.email, 'recoveryCodeUsed')).not.toBeNull()
  await age(client.session!)
  expect(code(await client.send('POST', '/api/account/verify', { recoveryCode: recoveryCodes[0] }))).toBe('wrong')
})

test('double authentification facultative : activer, puis désactiver avec un code seulement', async () => {
  const { client, user } = await loginMother()
  const other = new Client()
  await other.login(user.email)
  const setup = await client.send('POST', '/api/mfa/setup', {})
  expect(setup.headers.get('cache-control')).toBe('no-store')
  const { secret } = setup.data as { secret: string }

  // L'identité est redemandée au milieu : la clé affichée reste la bonne.
  await age(client.session!)
  await client.send('POST', '/api/account/verify/start', {})
  await client.send('POST', '/api/account/verify', { code: (await readMail(user.email, 60, mails.identity.subject))!.code })
  expect((await client.send('POST', '/api/mfa/activate', { code: totpNow(secret) })).status).toBe(200)
  expect((await other.send('GET', '/api/account')).status).toBe(401)
  // La clé n'est plus jamais donnée.
  expect((await client.send('POST', '/api/mfa/setup', {})).status).toBe(401)
  expect(JSON.stringify((await client.send('GET', '/api/account')).data)).not.toContain(secret)

  await other.login(user.email)
  expect(code(await other.send('GET', '/api/account'))).toBe('login')
  await forgetLastTotp(user.id)
  for (const body of [{}, { code: '' }, { code: '12345' }]) expect((await client.send('POST', '/api/mfa/disable', body)).status).toBe(400)
  expect(code(await client.send('POST', '/api/mfa/disable', { code: '000000' }))).toBe('wrong')
  expect(await db.twoFactor.count({ where: { userId: user.id } })).toBe(1)
  expect((await client.send('POST', '/api/mfa/disable', { code: totpNow(secret) })).status).toBe(200)
  expect(await db.twoFactor.count({ where: { userId: user.id } })).toBe(0)
  expect(await db.recoveryCode.count({ where: { userId: user.id } })).toBe(0)
  expect(await notice(user.email, 'twoFactorDisabled')).not.toBeNull()
  expect((await client.send('GET', '/api/account')).status).toBe(200)
})

test('changement d\'adresse : confirmé, utilisé une fois, anciennes sessions refusées', async () => {
  const { client, user } = await loginMother()
  const other = new Client()
  await other.login(user.email)
  // Un lien de connexion demandé avant, resté dans l'ancienne boîte
  const waiting = new Client()
  await forgetPace(user.email)
  await waiting.start(user.email)
  const oldLink = (await readMail(user.email))!
  const email = unknownEmail()
  expect(code(await client.send('POST', '/api/account/email', { email: user.email.toUpperCase() }))).toBe('same')
  expect((await client.send('POST', '/api/account/email', { email: email.toUpperCase() })).data).toEqual({ ok: true })
  const mail = (await readMail(email, 60, changeSubject))!
  expect(mail.link).toMatch(/^https:\/\/localhost:3443\/nouvelle-adresse#[\w-]{43}$/)
  expect(mail.text).not.toContain('Test')
  expect(await db.user.findUnique({ where: { id: user.id } })).toMatchObject({ email: user.email })

  // Sans session, ou avec celle d'une autre, le lien ne fait rien et reste valable.
  expect((await new Client().send('POST', '/api/account/email/confirm', { token: mail.token })).status).toBe(401)
  const stranger = await loginMother()
  expect(code(await stranger.client.send('POST', '/api/account/email/confirm', { token: mail.token }))).toBe('expired')
  // Ce lien n'est pas un lien de connexion.
  expect((await new Client().link(mail.token)).status).not.toBe(200)

  const old = client.session
  const done = await client.send('POST', '/api/account/email/confirm', { token: mail.token })
  expect([done.status, done.data]).toEqual([200, { next: '/espace/compte' }])
  expect(code(await client.send('POST', '/api/account/email/confirm', { token: mail.token }))).toBe('expired')
  expect((await client.send('GET', '/api/account')).data.email).toBe(email)
  for (const cookie of [other.session, old]) {
    expect((await new Client().send('GET', '/api/account', undefined, { cookie: `__Host-session=${cookie}` })).status).toBe(401)
  }
  expect((await waiting.link(oldLink.token)).status).not.toBe(200)
  expect((await waiting.code(oldLink.code)).status).not.toBe(200)
  const warned = (await notice(user.email, 'emailChanged'))!
  expect(warned.text).not.toContain(email)
  await new Client().start(user.email)
  expect(await readMail(user.email, 12)).toBeNull()
})

test('changement d\'adresse : adresse déjà prise et lien expiré, sans rien révéler', async () => {
  const { client, user } = await loginMother()
  const taken = await createUser()
  const free = unknownEmail()
  const known = await client.send('POST', '/api/account/email', { email: taken.email })
  expect(await readMail(taken.email, 15, changeSubject)).toBeNull()
  const unknown = await client.send('POST', '/api/account/email', { email: free })
  expect([known.status, known.data]).toEqual([unknown.status, unknown.data])
  const first = (await readMail(free, 60, changeSubject))!

  // L'adresse est prise entre l'envoi et le clic : la même réponse qu'un lien expiré.
  await db.user.update({ where: { id: taken.id }, data: { email: free } })
  const late = await client.send('POST', '/api/account/email/confirm', { token: first.token })
  const again = unknownEmail()
  await client.send('POST', '/api/account/email', { email: again })
  const second = (await readMail(again, 60, changeSubject))!
  await redis.pexpire(`email-change:${user.id}`, 1)
  await new Promise(resolve => setTimeout(resolve, 20))
  const expired = await client.send('POST', '/api/account/email/confirm', { token: second.token })
  expect([late.status, late.data.data]).toEqual([expired.status, expired.data.data])
  expect(late.status).toBe(410)
  expect(await db.user.findUnique({ where: { id: user.id } })).toMatchObject({ email: user.email })
})

test('« fermer mes autres appareils » annule aussi un changement d\'adresse demandé par un intrus', async () => {
  const { client, user } = await loginMother()
  const thief = new Client()
  await thief.login(user.email)
  const email = unknownEmail()
  await thief.send('POST', '/api/account/email', { email })
  const mail = (await readMail(email, 60, changeSubject))!
  expect((await client.send('POST', '/api/account/sessions/close-others', {})).status).toBe(200)
  expect((await thief.send('POST', '/api/account/email/confirm', { token: mail.token })).status).toBe(401)
  expect(code(await client.send('POST', '/api/account/email/confirm', { token: mail.token }))).toBe('expired')
})

test('export et suppression : fichier complet, puis plus rien, sauf la commande sans lien', async () => {
  const { mother, order } = await createFullAccount()
  const client = new Client()
  const other = new Client()
  await client.login(mother.email)
  await forgetPace(mother.email)
  await other.login(mother.email)
  const file = await client.send('POST', '/api/account/export', {})
  expect(file.headers.get('cache-control')).toBe('no-store')
  expect(file.data.informations).toMatchObject({ email: mother.email })

  for (const confirmation of ['', 'oui', 'supprime', undefined]) expect((await client.send('POST', '/api/account/delete', { confirmation })).status).toBe(400)
  expect(await db.user.count({ where: { id: mother.id } })).toBe(1)
  expect((await client.send('POST', '/api/account/delete', { confirmation: ' Supprimer ' })).status).toBe(200)
  expect(client.session).toBeUndefined()
  expect((await other.send('GET', '/api/account')).status).toBe(401)
  expect(await db.user.count({ where: { id: mother.id } })).toBe(0)
  expect(await db.order.findUnique({ where: { id: order.id } })).toMatchObject({ userId: null, totalCents: 49000 })
  expect((await redis.keys('*')).filter(key => key.includes(mother.id))).toEqual([])
  await new Client().start(mother.email)
  expect(await readMail(mother.email, 12)).toBeNull()
})

test('chaque action sensible a sa limite', async () => {
  const { client, user } = await loginMother()
  const tries = async (path: string, body: () => unknown, count = 12) => {
    const statuses = []
    for (let i = 0; i < count; i++) statuses.push((await client.send('POST', path, body())).status)
    return statuses
  }
  expect((await tries('/api/account/export', () => ({}))).filter(status => status === 200)).toHaveLength(5)
  expect((await tries('/api/account/email', () => ({ email: user.email.replace('@', `+${randomUUID().slice(0, 8)}@`) }))).filter(status => status === 200)).toHaveLength(5)
  expect((await tries('/api/account/verify/start', () => ({}))).filter(status => status === 200)).toHaveLength(5)
  expect((await tries('/api/account/verify', () => ({ code: '000000' }))).filter(status => status === 401)).toHaveLength(10)
  expect((await tries('/api/account/email/confirm', () => ({ token: 'a'.repeat(43) }))).filter(status => status === 410)).toHaveLength(10)
  await dropMails(user.email)
})

test('le journal note les actions sensibles, sans donnée personnelle, date, accord ni secret', async () => {
  const server = await startServer(3105)
  try {
    const { client, user } = await loginMother(new Client(server.url))
    const email = unknownEmail()
    await client.send('PUT', '/api/account/profile', { ...profile, firstName: 'PrénomVisible' })
    await client.send('PUT', '/api/account/journey', { ...dates, consent: 'sante-4', weekly: true })
    await client.send('PUT', '/api/account/journey', { ...dates, dueDate: '1990-01-01' })
    await client.send('PUT', '/api/account/marketing', { accepts: true, version: 'informations-2' })
    await client.send('DELETE', '/api/account/journey')
    await client.send('POST', '/api/account/export', {})
    await client.send('POST', '/api/account/email', { email })
    const change = (await readMail(email, 60, changeSubject))!
    await client.send('POST', '/api/account/email/confirm', { token: change.token })
    const { secret } = (await client.send('POST', '/api/mfa/setup', {})).data as { secret: string }
    const { recoveryCodes } = (await client.send('POST', '/api/mfa/activate', { code: totpNow(secret) })).data as { recoveryCodes: string[] }
    await client.send('POST', '/api/mfa/disable', { recoveryCode: recoveryCodes[0] })
    await client.send('POST', '/api/account/delete', { confirmation: 'supprimer' })
    expect(await db.user.count({ where: { id: user.id } })).toBe(0)

    const log = server.output()
    for (const event of ['data_exported', 'email_change_requested', 'email_changed', 'two_factor_enabled', 'two_factor_disabled', 'account_deleted']) expect(log).toContain(event)
    for (const value of [user.email, email, 'PrénomVisible', dates.dueDate, '1990-01-01', 'sante-4', 'informations-2', 'HEALTH', 'journey', change.token, secret, recoveryCodes[0]!, client.ip]) {
      expect(log, value).not.toContain(value)
    }
  }
  finally {
    server.stop()
  }
})
