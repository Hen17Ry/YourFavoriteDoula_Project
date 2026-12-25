import { request } from 'node:http'
import { expect, test } from '@playwright/test'
import { createUser, db } from '../db/factories'
import { BASE, Client, dropMails, forgetLastTotp, loginDoula, loginMother, newIp, readMail, totpNow, unknownEmail } from './client'
import { startServer } from './server'

// Essais de contournement. Chaque résultat est noté dans docs/securite.md.

/** Requête brute : `fetch` nettoie les adresses et refuse certains en-têtes. */
function raw(path: string, options: { method?: string, headers?: Record<string, string> } = {}): Promise<{ status: number, body: string, headers: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port: 3100, path, method: options.method ?? 'GET', headers: { 'x-forwarded-for': newIp(), ...options.headers } }, (response) => {
      let body = ''
      response.on('data', data => body += data)
      response.on('end', () => resolve({ status: response.statusCode!, body, headers: response.headers }))
    }).on('error', reject).end()
  })
}
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!

test('adresses déformées : aucune ne mène aux données de la doula', async () => {
  const { client, user } = await loginMother()
  const pending = new Client()
  await pending.login((await createUser('DOULA')).email)
  const paths = [
    '/api/doula/overview/', '//api/doula/overview', '/api//doula/overview', '/api/./doula/overview', '/api/health/../doula/overview',
    '/%61pi/doula/overview', '/api/%64oula/overview', '/api/doula%2foverview', '/api\\doula\\overview', '/API/DOULA/OVERVIEW', '/api/doula/overview;x', '/api/doula/overview%00',
    '/api/doula/overview?a=/api/health', '/api/doula/overview#/api/health', 'http://127.0.0.1:3100/api/doula/overview',
    '/doula/', '//doula', '/DOULA', '/%64oula', '/doula/_payload.json', '/doula/_payload.js', '/espace/../doula', '/doula?retour=/espace', '/doula.json',
    '/__nuxt_error?url=/doula&statusCode=200', '/__nuxt_island/doula.json', '/_nuxt/../doula', '/_nuxt/..%2f..%2fserver/index.mjs', '/..%2f..%2f.env', '/.env',
  ]
  for (const cookie of ['', `__Host-session=${client.session}`, `__Host-session=${pending.session}`]) {
    for (const path of paths) {
      for (const method of ['GET', 'HEAD']) {
        const { status, body } = await raw(path, { method, headers: { cookie } })
        expect(body, `${method} ${path}`).not.toMatch(/Espace doula|"firstName"|AUTH_KEY/)
        expect([200, 500].includes(status) && !body.includes('Cette page') && path.includes('api'), `${method} ${path} : ${status}`).toBe(false)
      }
    }
  }
  expect(user.role).toBe('MOTHER')
})

test('en-têtes qui se font passer pour un autre : Host, méthode, adresse d\'origine', async () => {
  const { email } = await createUser()
  await new Client().send('POST', '/api/auth/start', { email }, { 'x-forwarded-host': 'autre.fr', 'x-forwarded-proto': 'https', 'forwarded': 'host=autre.fr' })
  expect((await readMail(email))!.link).toMatch(/^http:\/\/127\.0\.0\.1:3100\//)

  const { client } = await loginMother()
  const cookie = `__Host-session=${client.session}`
  for (const headers of [{ 'x-original-url': '/api/doula/overview' }, { 'x-rewrite-url': '/api/doula/overview' }, { 'x-middleware-subrequest': '1' }, { 'x-nuxt-error': '1' }] as Record<string, string>[]) {
    expect((await raw('/api/doula/overview', { headers: { cookie, ...headers } })).status).toBe(403)
  }
  // Une fausse méthode ne permet pas de se passer du contrôle d'origine.
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'PROPFIND']) {
    expect((await raw('/api/auth/logout', { method, headers: { cookie, 'origin': 'https://autre.fr', 'x-http-method-override': 'GET', 'content-length': '0' } })).status, method).not.toBe(200)
  }
  expect((await raw('/api/auth/logout?_method=POST', { headers: { cookie } })).status).not.toBe(200)
  expect((await client.send('GET', '/api/mother/overview')).status).toBe(200)
})

test('sans proxy déclaré, changer X-Forwarded-For ne contourne pas la limite', async () => {
  const server = await startServer(3104, { TRUSTED_PROXIES: '', REDIS_URL: process.env.TEST_REDIS_URL!.replace(/\d+$/, '2') })
  try {
    const statuses = []
    for (let i = 0; i < 22; i++) statuses.push((await new Client(server.url).start(unknownEmail())).status)
    // La base Redis 2 garde le compteur d'un lancement à l'autre : seul compte le blocage à la fin.
    expect(statuses.at(-1)).toBe(429)
  }
  finally {
    server.stop()
  }
})

test('tout essayer en même temps : code, application et codes de secours restent limités', async () => {
  const { email } = await createUser()
  const client = new Client()
  await client.start(email)
  const mail = (await readMail(email))!
  const guesses = Array.from({ length: 50 }, (_, i) => String((Number(mail.code) + 1 + i) % 1_000_000).padStart(6, '0'))
  const answers = await Promise.all(guesses.map(code => client.code(code).then(({ data }) => data.data?.code)))
  expect(answers.filter(code => code === 'wrong')).toHaveLength(4)
  expect((await client.code(mail.code)).status).toBe(401)

  const doula = await loginDoula()
  const thief = new Client()
  await thief.login(doula.user.email)
  const tries = await Promise.all(Array.from({ length: 60 }, (_, i) =>
    thief.send('POST', '/api/mfa/verify', i % 2 ? { code: String(i).padStart(6, '0') } : { recoveryCode: `AAAA-AAAA-AA${String(i + 10)}` }).then(({ status }) => status)))
  expect(tries.filter(status => status === 401)).toHaveLength(5)
  expect(tries.filter(status => status === 429)).toHaveLength(55)
  // Pendant l'attente, même le bon code est refusé, mais la doula déjà connectée n'est pas gênée.
  await forgetLastTotp(doula.user.id)
  expect((await thief.send('POST', '/api/mfa/verify', { code: totpNow(doula.secret) })).status).toBe(429)
  expect((await doula.client.send('GET', '/api/doula/overview')).status).toBe(200)
})

test('deux activations en parallèle : une seule application est acceptée', async () => {
  const user = await createUser('DOULA')
  const sessions = [new Client(), new Client()]
  const secrets: string[] = []
  for (const client of sessions) {
    await client.login(user.email)
    secrets.push(((await client.send('POST', '/api/mfa/setup', {})).data as { secret: string }).secret)
  }
  expect(secrets[0]).not.toBe(secrets[1])
  // Le secret de l'un ne marche pas dans la session de l'autre.
  expect((await sessions[1]!.send('POST', '/api/mfa/activate', { code: totpNow(secrets[0]!) })).status).toBe(401)
  const results = await Promise.all(sessions.map((client, i) => client.send('POST', '/api/mfa/activate', { code: totpNow(secrets[i]!) })))
  expect(results.map(({ status }) => status).sort()).toEqual([200, 401])
  const loser = sessions[results.findIndex(({ status }) => status !== 200)]!
  expect((await loser.send('GET', '/api/doula/overview')).status).toBe(401)
  expect(await db.recoveryCode.count({ where: { userId: user.id } })).toBe(10)
})

test('adresses e-mail piégées : aucun envoi ailleurs, aucun en-tête ajouté', async () => {
  const { email } = await createUser()
  const client = new Client()
  for (const bad of [`${email},pirate@example.com`, `${email}\r\nBcc: pirate@example.com`, `<${email}>`, `${email}\u0000`, `pirate@example.com ${email}`, `"${email}" <pirate@example.com>`]) {
    expect((await client.start(bad)).status, JSON.stringify(bad)).toBe(400)
  }
  // Une majuscule ou un espace ne crée pas une seconde série de places ni d'essais.
  expect((await client.start(` ${email.toUpperCase()} `)).status).toBe(200)
  expect(await readMail(email)).not.toBeNull()
  await new Client().start(email)
  expect(await readMail(email, 10)).toBeNull()
})

test('la durée des réponses ne dit pas si le compte existe', async () => {
  test.slow()
  const times = { known: [] as number[], unknown: [] as number[], knownNext: [] as number[], unknownNext: [] as number[] }
  const known = await Promise.all(Array.from({ length: 100 }, () => createUser()))
  const measure = async (work: () => Promise<unknown>) => {
    const start = performance.now()
    await work()
    return performance.now() - start
  }
  for (const [i, user] of known.entries()) {
    const pairs = [['known', user.email], ['unknown', unknownEmail()]] as const
    for (const [name, email] of i % 2 ? pairs : [...pairs].reverse()) {
      const client = new Client()
      times[name].push(await measure(() => client.start(email)))
      // Juste après, pendant que l'e-mail part
      times[`${name}Next`].push(await measure(() => client.code('000000')))
      await new Promise(resolve => setTimeout(resolve, 60))
    }
  }
  await new Promise(resolve => setTimeout(resolve, 1200))
  for (const { email } of known) await dropMails(email)
  const result = Object.fromEntries(Object.entries(times).map(([name, values]) => [name, Number(median(values).toFixed(2))]))
  console.info('Durées médianes en ms :', JSON.stringify(result))
  expect(Math.abs(result.known! - result.unknown!)).toBeLessThan(1.5)
  expect(Math.abs(result.knownNext! - result.unknownNext!)).toBeLessThan(1.5)
})

test('voler, deviner ou échanger un identifiant de session ne marche pas', async () => {
  const { client: mother, user } = await loginMother()
  const { client: doula } = await loginDoula()
  const { createHash } = await import('node:crypto')
  const stored = createHash('sha256').update(mother.session!).digest('hex')
  for (const value of [stored, stored.slice(0, 43), user.id, 'A'.repeat(43), '', '*', '../x', `${mother.session}x`, mother.session!.toLowerCase()]) {
    const thief = new Client()
    thief.cookies.set('__Host-session', value)
    expect((await thief.send('GET', '/api/mother/overview')).status, value).toBe(401)
  }
  // Un cookie de demande n'est pas un cookie de session, et le nom sans préfixe est ignoré.
  const swapped = new Client()
  swapped.cookies.set('session', doula.session!)
  swapped.cookies.set('__Host-login', doula.session!)
  expect((await swapped.send('GET', '/api/doula/overview')).status).toBe(401)
  expect(BASE).toContain('127.0.0.1')
})
