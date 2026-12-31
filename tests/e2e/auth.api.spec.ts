import { expect, test } from '@playwright/test'
import { changeRole, deleteAccount } from '../../server/utils/accounts'
import { resetTwoFactor } from '../../server/utils/two-factor'
import { createUser, db, redis } from '../db/factories'
import { listApiRoutes } from '../routes'
import { PARTIAL_API, PUBLIC_API, SIGNED_API } from '../../server/utils/access'
import { Client, forgetLastTotp, loginDoula, loginMother, newIp, raw, readMail, totpNow, unknownEmail } from './client'

test.describe('connexion', () => {
  test('compte connu ou inconnu : même réponse, et un seul e-mail', async () => {
    const { email } = await createUser()
    const stranger = unknownEmail()
    const answers = []
    for (const address of [email, stranger]) {
      const client = new Client()
      const start = await client.start(address)
      const headers = Object.fromEntries([...start.headers].filter(([name]) => !['date', 'set-cookie'].includes(name)))
      const cookie = start.headers.getSetCookie().map(value => value.replace(/=[\w-]{43}/, '=…').replace(/Expires=[^;]+/i, ''))
      const code = await client.code('000000')
      answers.push({ status: start.status, body: start.data, headers, cookie, code: code.status, reason: code.data.data })
    }
    expect(answers[0]).toEqual(answers[1])
    expect(await readMail(email)).not.toBeNull()
    expect(await readMail(stranger, 5)).toBeNull()
  })

  test('cookie de session : protégé, et nouvel identifiant à chaque étape', async () => {
    const user = await createUser('DOULA')
    const client = new Client()
    client.cookies.set('__Host-session', 'A'.repeat(43)) // identifiant imposé par un attaquant
    const login = await client.login(user.email)
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('__Host-session='))!
    for (const part of [/HttpOnly/, /Secure/, /SameSite=Lax/, /Path=\/(;|$)/]) expect(cookie).toMatch(part)
    expect(cookie).not.toMatch(/Domain/i)
    const pending = client.session!
    expect(pending).not.toBe('A'.repeat(43))

    const { secret } = (await client.send('POST', '/api/mfa/setup', {})).data as { secret: string }
    await client.send('POST', '/api/mfa/activate', { code: totpNow(secret) })
    expect(client.session).not.toBe(pending)
    const old = new Client()
    old.cookies.set('__Host-session', pending)
    expect((await old.send('GET', '/api/session')).data).toEqual({ stage: null, role: null, paused: false })
    expect((await old.send('POST', '/api/mfa/setup', {})).status).toBe(401)
  })

  test('ouvrir le lien ne consomme rien ; l\'utiliser une fois l\'annule', async () => {
    const { email } = await createUser()
    await new Client().start(email)
    const { link, token } = (await readMail(email))!
    expect(link).toMatch(/\/connexion\/lien#[\w-]{43}$/)
    for (let i = 0; i < 3; i++) {
      for (const method of ['GET', 'HEAD']) expect((await raw(new URL(link).pathname, { method })).status).toBe(200)
    }
    const phone = new Client()
    const uses = await Promise.all([phone.link(token), new Client().link(token), new Client().link(token)])
    expect(uses.map(use => use.status).sort()).toEqual([200, 401, 401])
    expect((await new Client().link(token)).data.data).toEqual({ code: 'expired' })
  })

  test('limite par adresse IP, avec un temps d\'attente, sans gêner une autre adresse', async () => {
    const client = new Client()
    const statuses = []
    for (let i = 0; i < 21; i++) statuses.push((await client.start(unknownEmail())).status)
    expect(statuses.slice(0, 20).every(status => status === 200)).toBe(true)
    const refused = await client.start(unknownEmail())
    expect(statuses[20]).toBe(429)
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(30)
    // Une fausse adresse ne trompe ni Caddy ni Nuxt : seule compte celle que Caddy constate.
    for (const forged of [newIp(), `${newIp()}, ${client.ip}`, `${client.ip}, ${newIp()}`, `${newIp()}, 127.0.0.1`]) {
      expect((await client.send('POST', '/api/auth/start', { email: unknownEmail() }, { 'x-forwarded-for': forged, 'x-real-ip': newIp(), 'forwarded': `for=${newIp()}` })).status, forged).toBe(429)
    }
    expect((await new Client().start(unknownEmail())).status).toBe(200)
  })

  test('un inconnu insiste sur l\'adresse d\'une mère : elle entre quand même', async () => {
    const { email } = await createUser()
    const attacker = new Client()
    for (let i = 0; i < 10; i++) {
      await attacker.start(email)
      for (let j = 0; j < 6; j++) await attacker.code('000000')
    }
    const mother = new Client()
    expect((await mother.start(email)).status).toBe(200)
    const mail = (await readMail(email))!
    expect((await mother.link(mail.token)).data).toEqual({ next: '/espace' })
  })

  test('entrées refusées, sans répéter ce qui a été envoyé', async () => {
    const client = new Client()
    for (const body of [{}, { email: 'pas-une-adresse' }, { email: ['a@example.com'] }, { email: 'a@example.com', role: 'ADMIN' }, { email: `${'a'.repeat(300)}@example.com` }, 'null', '{', '[]']) {
      const response = await client.send('POST', '/api/auth/start', body)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(JSON.stringify(response.data)).not.toMatch(/pas-une-adresse|ADMIN|aaaa/)
    }
    expect((await client.send('POST', '/api/auth/start', 'email=a@example.com', { 'content-type': 'text/plain' })).status).toBe(400)
  })

  test('retour après connexion : jamais vers un autre site', async () => {
    for (const [returnTo, next] of [['/espace/carnet', '/espace/carnet'], ['/espace/inconnue', '/espace'], ['https://autre.fr', '/espace'], ['//autre.fr', '/espace'], ['/\\autre.fr', '/espace'], ['/doula', '/espace']]) {
      const { email } = await createUser()
      const client = new Client()
      await client.start(email)
      const { code } = (await readMail(email))!
      expect((await client.send('POST', '/api/auth/code', { code, returnTo })).data).toEqual({ next })
    }
  })
})

test.describe('double authentification', () => {
  test('doula ou administrateur sans TOTP : aucune page ni API de son espace', async () => {
    for (const [role, home] of [['DOULA', '/doula'], ['ADMIN', '/admin']] as const) {
      const client = new Client()
      const { email } = await createUser(role)
      expect((await client.login(email)).data).toEqual({ next: '/connexion/activation' })
      expect((await client.send('GET', `/api${home}/overview`)).status).toBe(401)
      const page = await client.send('GET', home)
      expect([page.status, page.headers.get('location')]).toEqual([302, '/connexion/activation'])
      // On ne peut pas sauter l'activation en passant par la vérification.
      expect((await client.send('POST', '/api/mfa/verify', { code: '000000' })).status).toBe(401)
    }
  })

  test('code rejoué refusé, code de secours à usage unique', async () => {
    const { user, secret, activationCode, recoveryCodes } = await loginDoula()
    expect(recoveryCodes).toHaveLength(10)
    const again = new Client()
    expect((await again.login(user.email)).data).toEqual({ next: '/connexion/verification' })
    expect((await again.send('GET', '/api/doula/overview')).status).toBe(401)
    expect((await again.send('POST', '/api/mfa/setup', {})).status).toBe(401)
    // Le code qui vient de servir à l'activation
    expect((await again.send('POST', '/api/mfa/verify', { code: activationCode })).status).toBe(401)
    expect((await again.send('POST', '/api/mfa/verify', { recoveryCode: recoveryCodes[0] })).data).toEqual({ next: '/doula' })
    expect((await again.send('GET', '/api/doula/overview')).status).toBe(200)

    const third = new Client()
    await third.login(user.email)
    expect((await third.send('POST', '/api/mfa/verify', { recoveryCode: recoveryCodes[0] })).status).toBe(401)
    await forgetLastTotp(user.id)
    expect((await third.send('POST', '/api/mfa/verify', { code: totpNow(secret) })).data).toEqual({ next: '/doula' })
  })

  test('essais limités par compte, même en changeant d\'adresse IP et de session', async () => {
    const { user } = await loginDoula()
    const statuses = []
    for (let i = 0; i < 3; i++) {
      const client = new Client()
      await client.login(user.email)
      for (let j = 0; j < 3; j++) statuses.push((await client.send('POST', '/api/mfa/verify', { code: '000000' })).status)
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429, 429, 429])
  })

  test('téléphone perdu : la réinitialisation coupe les sessions et redemande l\'activation', async () => {
    const { client, user } = await loginDoula()
    await resetTwoFactor(db, redis, user.id)
    expect((await client.send('GET', '/api/doula/overview')).status).toBe(401)
    expect((await new Client().login(user.email)).data).toEqual({ next: '/connexion/activation' })
  })

  test('une double authentification retirée directement en base ferme aussi l\'accès', async () => {
    const { client, user } = await loginDoula()
    await db.twoFactor.delete({ where: { userId: user.id } })
    expect((await client.send('GET', '/api/doula/overview')).status).toBe(401)
  })
})

test.describe('sessions et droits', () => {
  test('mère refusée chez la doula, doula refusée chez la mère', async () => {
    const [{ client: mother }, { client: doula }] = [await loginMother(), await loginDoula()]
    expect((await mother.send('GET', '/api/mother/overview')).status).toBe(200)
    expect((await mother.send('GET', '/api/doula/overview')).status).toBe(403)
    expect((await mother.send('GET', '/doula')).status).toBe(404)
    expect((await doula.send('GET', '/api/mother/overview')).status).toBe(403)
    expect((await doula.send('GET', '/espace')).status).toBe(404)
  })

  test('déconnexion simple, puis de tous les appareils', async () => {
    const { client: phone, user } = await loginMother()
    const laptop = new Client()
    const tablet = new Client()
    await laptop.login(user.email)
    await tablet.login(user.email)
    const stolen = new Client()
    stolen.cookies.set('__Host-session', phone.session!)
    await phone.send('POST', '/api/auth/logout', {})
    expect((await stolen.send('GET', '/api/mother/overview')).status).toBe(401)
    expect((await laptop.send('GET', '/api/mother/overview')).status).toBe(200)
    const copy = new Client()
    copy.cookies.set('__Host-session', laptop.session!)
    await laptop.send('POST', '/api/auth/logout-all', {})
    for (const client of [copy, tablet]) expect((await client.send('GET', '/api/mother/overview')).status).toBe(401)
  })

  test('rôle changé ou compte supprimé, même directement en base : accès coupé', async () => {
    const [a, b, c, d] = [await loginMother(), await loginMother(), await loginMother(), await loginMother()]
    await changeRole(db, redis, a.user.id, 'DOULA')
    await db.user.update({ where: { id: b.user.id }, data: { role: 'ADMIN', staffStatus: 'ACTIVE' } })
    await deleteAccount(db, redis, c.user.id)
    await db.user.delete({ where: { id: d.user.id } })
    for (const { client } of [a, b, c, d]) {
      expect((await client.send('GET', '/api/mother/overview')).status).toBe(401)
      expect((await client.send('GET', '/api/doula/overview')).status).toBe(401)
    }
  })

  test('rien de privé en cache', async () => {
    const { client } = await loginMother()
    for (const path of ['/espace', '/api/mother/overview', '/api/session', '/connexion', '/connexion/lien']) {
      expect((await client.send('GET', path)).headers.get('cache-control'), path).toBe('no-store')
    }
    expect((await raw('/logo/navbar.svg')).headers.get('cache-control')).not.toBe('no-store')
  })
})

test('chaque route d\'API est publique ou refusée sans session, et vérifie son origine', async () => {
  const { client: mother } = await loginMother()
  const pending = new Client()
  await pending.login((await createUser('DOULA')).email)
  const routes = await listApiRoutes()
  expect(routes.length).toBeGreaterThan(8)
  for (const { route, method, path } of routes) {
    const body = method === 'GET' ? undefined : {}
    const anonymous = await new Client().send(method, path, body)
    if (PUBLIC_API.includes(route)) expect(anonymous.status, route).not.toBe(401)
    else expect(anonymous.status, route).toBe(401)

    if (!PUBLIC_API.includes(route) && !PARTIAL_API.includes(route)) expect((await pending.send(method, path, body)).status, `${route} sans TOTP`).toBe(401)
    if (method === 'GET') continue
    for (const headers of [{ origin: 'https://autre.fr' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: 'null' }] as Record<string, string>[]) {
      const foreign = await mother.send(method, path, body, headers)
      // Le prestataire n'est pas un navigateur : c'est sa signature qui est exigée, d'où que vienne la demande
      if (SIGNED_API.includes(route)) expect(foreign.status, `${route} sans signature`).toBe(400)
      else expect([foreign.status, foreign.data.data], `${route} depuis ${JSON.stringify(headers)}`).toEqual([403, { code: 'origin' }])
    }
  }
  // Une route oubliée ou mal écrite reste fermée.
  for (const path of ['/api/inconnue', '/api/Session', '/api/session/', '/api//session', '/api/auth/start/']) {
    expect((await new Client().send('GET', path)).status, path).toBe(401)
  }
  expect((await mother.send('GET', '/api/mother/overview')).status).toBe(200)
})
