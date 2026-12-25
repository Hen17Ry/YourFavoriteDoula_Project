import { randomInt, randomUUID } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'
import { createUser, db } from '../db/factories'

export const BASE = 'http://127.0.0.1:3100'
const MAILPIT = `http://127.0.0.1:${process.env.MAILPIT_PORT ?? 8025}/api/v1`

export const newIp = () => `10.${randomInt(256)}.${randomInt(256)}.${1 + randomInt(254)}`

export interface LoginMail { text: string, html: string, link: string, token: string, code: string }

/** Attend l'e-mail, le lit, puis le retire de Mailpit. */
export async function readMail(to: string, tries = 60): Promise<LoginMail | null> {
  for (let i = 0; i < tries; i++) {
    const found = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages: { ID: string }[] }
    const id = found.messages[0]?.ID
    if (id) {
      const mail = await (await fetch(`${MAILPIT}/message/${id}`)).json() as { Text: string, HTML: string }
      await fetch(`${MAILPIT}/messages`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ IDs: [id] }) })
      const link = mail.Text.match(/https?:\S+/)![0]
      return { text: mail.Text, html: mail.HTML, link, token: link.split('#')[1]!, code: mail.Text.match(/^(\d{3}) (\d{3})\s*$/m)!.slice(1).join('') }
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return null
}

/** Retire de Mailpit les e-mails d'un test qui ne les lit pas. */
export const dropMails = (to: string) => fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`, { method: 'DELETE' })

/** Un navigateur réduit à l'essentiel : ses cookies et son adresse IP. Sert aussi à envoyer ce qu'un vrai refuserait. */
export class Client {
  cookies = new Map<string, string>()
  constructor(readonly base = BASE, readonly ip = newIp()) {}

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response & { data: Record<string, unknown> & { data?: { code: string } } }> {
    const response = await fetch(this.base + path, {
      method,
      redirect: 'manual',
      headers: {
        'x-forwarded-for': this.ip,
        ...(method === 'GET' ? {} : { 'origin': this.base, 'content-type': 'application/json' }),
        ...(this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/)!
      if (value) this.cookies.set(name!, value)
      else this.cookies.delete(name!)
    }
    const text = await response.text()
    let data
    try {
      data = JSON.parse(text)
    }
    catch {
      data = text
    }
    return Object.assign(response, { data })
  }

  get session() {
    return this.cookies.get('__Host-session')
  }

  start = (email: string) => this.send('POST', '/api/auth/start', { email })
  code = (code: string) => this.send('POST', '/api/auth/code', { code })
  link = (token: string) => this.send('POST', '/api/auth/link', { token })

  async login(email: string) {
    const { status } = await this.start(email)
    const mail = await readMail(email)
    if (!mail) throw new Error(`Aucun e-mail reçu, la demande a répondu ${status}`)
    return this.code(mail.code)
  }
}

export const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0')
export const totpNow = (secret: string) => new TOTP({ secret: Secret.fromBase32(secret) }).generate()
/** Évite d'attendre 30 secondes : le prochain code pourra servir. */
export const forgetLastTotp = (userId: string) => db.twoFactor.update({ where: { userId }, data: { lastUsedStep: 0 } })

export async function loginMother(client = new Client()) {
  const user = await createUser('MOTHER')
  await client.login(user.email)
  return { client, user }
}

/** Doula connectée, double authentification active. */
export async function loginDoula(role: 'DOULA' | 'ADMIN' = 'DOULA', client = new Client()) {
  const user = await createUser(role)
  await client.login(user.email)
  const { secret } = (await client.send('POST', '/api/mfa/setup', {})).data as { secret: string }
  const activationCode = totpNow(secret)
  const { recoveryCodes } = (await client.send('POST', '/api/mfa/activate', { code: activationCode })).data as { recoveryCodes: string[] }
  return { client, user, secret, activationCode, recoveryCodes }
}

export const unknownEmail = () => `${randomUUID()}@example.com`
