import { expect, test } from '@playwright/test'
import { createUser } from '../db/factories'
import { BASE, Client, loginMother, newIp, raw, readMail } from './client'

/** Ce que Caddy et Nuxt doivent garder juste ensemble. L'adresse IP est vérifiée dans auth.api.spec.ts, avec les limites. */

test('HTTP est redirigé vers HTTPS, sans rien poser ni servir', async () => {
  const response = await raw('/connexion?retour=/espace', { base: 'http://localhost:3180' })
  expect(response.status).toBe(308)
  expect(response.headers.get('location')).toBe(`${BASE}/connexion?retour=/espace`)
  expect(response.headers.getSetCookie()).toEqual([])
})

test('les redirections restent sur le site, en https', async () => {
  const { client } = await loginMother()
  for (const [from, to, headers] of [['/espace', '/connexion?retour=/espace', {}], ['/connexion', '/espace', { cookie: `__Host-session=${client.session}` }]] as const) {
    const response = await raw(from, { headers })
    expect(response.status, from).toBe(302)
    const target = new URL(response.headers.get('location')!, BASE + from)
    expect(target.href, from).toBe(BASE + to)
  }
})

test('origine : seule l\'adresse https exacte est acceptée', async () => {
  const { client } = await loginMother()
  const send = (origin: string) => client.send('POST', '/api/auth/start', { email: 'a' }, { origin })
  // 400 : l'origine est passée, c'est l'adresse e-mail qui est refusée
  expect((await send(BASE)).status).toBe(400)
  for (const origin of ['http://localhost:3443', 'https://localhost', 'https://localhost:3100', 'http://127.0.0.1:3100', 'https://127.0.0.1:3443', 'https://localhost:3443.evil.test']) {
    expect((await send(origin)).status, origin).toBe(403)
  }
})

test('liens des e-mails, cookies et en-têtes sont intacts après Caddy', async () => {
  const { email } = await createUser()
  const client = new Client()
  const start = await client.start(email)
  const mail = (await readMail(email))!
  expect(mail.link).toMatch(/^https:\/\/localhost:3443\/connexion\/lien#[\w-]{43}$/)
  expect(mail.html).not.toMatch(/http:\/\/|127\.0\.0\.1/)
  const login = await client.code(mail.code)
  const cookies = [...start.headers.getSetCookie(), ...login.headers.getSetCookie()]
  expect(cookies.map(cookie => cookie.split('=')[0])).toEqual(expect.arrayContaining(['__Host-login', '__Host-session']))
  for (const cookie of cookies) for (const part of [/; Secure/i, /; HttpOnly/i, /; SameSite=Lax/i, /; Path=\/(;|$)/i]) expect(cookie).toMatch(part)

  for (const path of ['/', '/connexion', '/api/session', '/logo/navbar.svg', '/inconnue']) {
    const { headers } = await raw(path)
    expect(headers.get('strict-transport-security'), path).toBe('max-age=31536000; includeSubDomains')
    expect(headers.get('x-content-type-options'), path).toBe('nosniff')
    expect(headers.get('x-frame-options'), path).toBe('DENY')
    // Une seule politique : deux en-têtes seraient réunis par une virgule
    expect(headers.get('content-security-policy'), path).toMatch(/^default-src 'none';[^,]*$/)
  }
})

test('un Host inconnu n\'atteint pas le site', async () => {
  const response = await raw('/connexion', { headers: { host: 'evil.test' }, ip: newIp() })
  expect(response.body).toBe('')
  expect(response.headers.get('x-frame-options')).toBeNull()
})
