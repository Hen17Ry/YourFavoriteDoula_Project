import { expect, test } from '@playwright/test'
import fr from '../texts'
import { createUser } from '../db/factories'
import { Client, loginDoula, loginMother, readMail, unknownEmail, wrongCode } from './client'
import { startDatabaseRelay, startRedisRelay, startServer } from './server'

test.describe.configure({ mode: 'default' })

test('Redis coupé puis bloqué : 503, jamais d\'accès ; tout revient ensuite', async () => {
  // Bloqué : chaque réponse attend 2 secondes avant d'abandonner.
  test.setTimeout(90_000)
  const relay = await startRedisRelay()
  const server = await startServer(3101, { REDIS_URL: relay.url })
  try {
    const { client } = await loginMother(new Client(server.url))
    for (const state of ['cut', 'frozen'] as const) {
      relay.set(state)
      for (const [method, path, body] of [['GET', '/api/mother/overview'], ['GET', '/api/doula/overview'], ['GET', '/espace'], ['POST', '/api/auth/start', { email: unknownEmail() }], ['POST', '/api/auth/code', { code: '123456' }], ['POST', '/api/auth/logout', {}]] as const) {
        const response = await client.send(method, path, body, path.startsWith('/api') ? {} : { accept: 'text/html' })
        expect(response.status, `${state} ${path}`).toBe(503)
        expect(JSON.stringify(response.data)).not.toMatch(/ECONN|redis|ioredis|Claire/i)
        if (path === '/espace') expect(response.data).toContain(fr.error.unavailable.title)
      }
      // Les pages publiques restent ouvertes.
      for (const path of ['/', '/connexion', '/connexion/lien']) expect((await client.send('GET', path)).status, path).toBe(200)
      relay.set('open')
      await expect.poll(async () => (await client.send('GET', '/api/mother/overview')).status, { timeout: 15_000 }).toBe(200)
    }
  }
  finally {
    if (test.info().errors.length) console.info(server.output())
    server.stop()
    relay.stop()
  }
})

test('PostgreSQL coupé puis bloqué : refus propre, aucun accès, aucun détail ; tout revient ensuite', async () => {
  test.setTimeout(150_000)
  const relay = await startDatabaseRelay(), server = await startServer(3104, { DATABASE_URL: relay.url })
  try {
    const { client, user } = await loginMother(new Client(server.url)), known = (await createUser()).email
    // Une page publique garde ses textes en mémoire : elle a déjà été vue une fois
    for (const path of ['/', '/signes-alerte', '/numeros']) expect((await client.send('GET', path)).status, path).toBe(200)
    for (const state of ['cut', 'frozen'] as const) {
      relay.set(state)
      // Ensemble : bloquée, la base fait attendre chacune quinze secondes
      await Promise.all(([
        ['GET', '/api/mother/overview'], ['GET', '/api/doula/overview'], ['GET', '/api/admin/overview'], ['GET', '/api/mother/notebook'], ['GET', '/api/program'], ['GET', '/espace'],
        ['POST', '/api/account/export', {}], ['GET', '/api/calls/slots'],
      ] as [string, string, object?][]).map(async ([method, path, body]) => {
        const response = await client.send(method, path, body, path.startsWith('/api') ? {} : { accept: 'text/html' })
        expect(response.status, `${state} ${path}`).toBe(503)
        expect(JSON.stringify(response.data), path).not.toMatch(/ECONN|prisma|postgres|5433|select |stack|node_modules|Claire/i)
      }))
      // Rien ne dit si l'adresse est connue
      const answers = await Promise.all([known, unknownEmail()].map(async email => (await new Client(server.url).start(email))))
      expect([answers[0]!.status, answers[0]!.data]).toEqual([answers[1]!.status, answers[1]!.data])
      // Les numéros d'urgence s'ouvrent toujours
      for (const path of ['/numeros', '/signes-alerte', '/connexion']) expect((await new Client(server.url).send('GET', path)).status, `${state} ${path}`).toBe(200)
      expect((await client.send('GET', '/api/health')).status).toBe(503)
      relay.set('open')
      await expect.poll(async () => (await client.send('GET', '/api/mother/overview')).status, { timeout: 30_000 }).toBe(200)
    }
    expect(server.output()).not.toMatch(new RegExp(`${user.email}|${known}|postgresql://`))
  }
  finally {
    if (test.info().errors.length) console.info(server.output().slice(-3000))
    server.stop()
    relay.stop()
  }
})

test('Mailpit arrêté : même réponse, et la demande ne compte pas', async () => {
  const server = await startServer(3102, { MAIL_URL: 'smtp://127.0.0.1:1' })
  try {
    const { email } = await createUser()
    expect((await new Client(server.url).start(email)).data).toEqual({ ok: true })
    await expect.poll(() => server.output()).toContain('login_email_failed')
    expect(server.output()).not.toContain(email)
    // Tout de suite après, un autre envoi est permis : aucun lien n'est arrivé.
    await new Client().start(email)
    expect(await readMail(email)).not.toBeNull()
  }
  finally {
    server.stop()
  }
})

test('les journaux gardent les événements, sans aucune donnée sensible', async () => {
  const server = await startServer(3103)
  try {
    const mother = new Client(server.url)
    const { email, firstName, id } = await createUser()
    await mother.start(email)
    const mail = (await readMail(email))!
    await mother.send('GET', `/connexion/lien?token=${mail.token}&email=${email}`)
    await mother.code(wrongCode(mail.code))
    await mother.link(mail.token)
    const session = mother.session!
    await mother.link(mail.token)
    await mother.send('GET', '/api/doula/overview')
    await mother.send('POST', '/api/auth/start', { email: 'faux', secret: mail.token })
    await mother.send('POST', '/api/auth/logout', {}, { origin: 'https://autre.fr' })
    await mother.send('POST', '/api/auth/logout', {})
    const { user: doula, secret, recoveryCodes, client } = await loginDoula('DOULA', new Client(server.url))
    const again = new Client(server.url)
    await again.login(doula.email)
    await again.send('POST', '/api/mfa/verify', { code: '000000' })
    await again.send('POST', '/api/mfa/verify', { recoveryCode: recoveryCodes[0] })
    await again.send('POST', '/api/auth/logout-all', {})

    const output = server.output()
    const events = output.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line).event)
    for (const event of ['login_requested', 'login_failed', 'login_succeeded', 'access_denied', 'origin_refused', 'logout', 'two_factor_enabled', 'two_factor_failed', 'recovery_code_used', 'logout_all']) expect(events).toContain(event)
    expect(output).toContain(id)
    for (const value of [email, doula.email, mail.token, mail.code, `${mail.code.slice(0, 3)} ${mail.code.slice(3)}`, session, client.session!, again.session ?? session, mother.ip, client.ip, secret, ...recoveryCodes, 'autre.fr']) {
      expect(output.includes(value), 'une donnée sensible est dans le journal').toBe(false)
    }
    expect(output).not.toMatch(new RegExp(`@example|"${firstName}"`))
  }
  finally {
    server.stop()
  }
})
