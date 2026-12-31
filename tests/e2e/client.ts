import { randomInt, randomUUID } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { Secret, TOTP } from 'otpauth'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { keyedHash, sha256 } from '../../server/utils/crypto'
import { createUser, db, redis } from '../db/factories'
import { BASE } from './server'

export { BASE }
const MAILPIT = `http://127.0.0.1:${process.env.MAILPIT_PORT ?? 8025}/api/v1`

/** Une adresse de cette machine : tout 127.x.y.z lui appartient. Les tests peuvent donc vraiment en partir. */
export const newIp = () => `127.${1 + randomInt(254)}.${randomInt(256)}.${1 + randomInt(254)}`

export interface RawOptions { base?: string, method?: string, headers?: Record<string, string>, body?: string, ip?: string }

/** Requête brute : `fetch` nettoie les adresses, refuse certains en-têtes et ne choisit pas son adresse IP. */
export function raw(path: string, { base = BASE, method = 'GET', headers = {}, body, ip = newIp() }: RawOptions = {}): Promise<{ status: number, body: string, headers: Headers }> {
  const { protocol, hostname, port, host } = new URL(base)
  const secure = protocol === 'https:'
  return new Promise((resolve, reject) => {
    const request = (secure ? httpsRequest : httpRequest)({
      host: '127.0.0.1', servername: secure ? hostname : undefined, port, path, method, localAddress: ip,
      // Certificat de test, pour cette seule adresse
      ...(base === BASE ? { rejectUnauthorized: false } : {}),
      headers: { host, ...(body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }), ...headers },
    }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', chunk => chunks.push(chunk)).on('error', reject).on('end', () => {
        const received = new Headers()
        for (let i = 0; i < response.rawHeaders.length; i += 2) received.append(response.rawHeaders[i]!, response.rawHeaders[i + 1]!)
        resolve({ status: response.statusCode!, body: Buffer.concat(chunks).toString(), headers: received })
      })
    })
    request.on('error', reject).end(body)
  })
}

export interface LoginMail { text: string, html: string, link: string, token: string, code: string }

/** Attend l'e-mail qui porte ce sujet, le lit, puis le retire de Mailpit. */
export async function readMail(to: string, tries = 60, subject = mails.login.subject): Promise<LoginMail | null> {
  for (let i = 0; i < tries; i++) {
    const found = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages: { ID: string, Subject: string }[] }
    const id = found.messages.find(message => message.Subject === subject)?.ID
    if (id) {
      const mail = await (await fetch(`${MAILPIT}/message/${id}`)).json() as { Text: string, HTML: string }
      await fetch(`${MAILPIT}/messages`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ IDs: [id] }) })
      const link = mail.Text.match(/https?:\S+/)?.[0] ?? ''
      return { text: mail.Text, html: mail.HTML, link, token: link.split('#')[1] ?? '', code: mail.Text.match(/^(\d{3}) (\d{3})\s*$/m)?.slice(1).join('') ?? '' }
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

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number, headers: Headers, data: Record<string, unknown> & { data?: { code: string } } }> {
    const direct = this.base !== BASE
    const response = await raw(path, {
      base: this.base,
      method,
      ip: direct ? '127.0.0.1' : this.ip,
      headers: {
        // Sans Caddy devant, le test joue son rôle
        ...(direct ? { 'x-forwarded-for': this.ip } : {}),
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
    let data
    try {
      data = JSON.parse(response.body)
    }
    catch {
      data = response.body
    }
    return { status: response.status, headers: response.headers, data }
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

/** Installation terminée, mais aucun horaire : aucune heure à réserver chez elle. L'administrateur, lui, peut lui confier un appel. */
export const finishSetup = (doulaId: string) => db.doulaCalendar.create({ data: { doulaId, readyAt: new Date() } })

/** Doula ou administrateur connecté, double authentification active. */
/** `known` : une doula déjà créée, avec ses horaires. */
export async function loginDoula(role: 'DOULA' | 'ADMIN' = 'DOULA', client = new Client(), known?: Awaited<ReturnType<typeof createUser>>) {
  const user = known ?? await createUser(role)
  if (role === 'DOULA' && !known) await finishSetup(user.id)
  await client.login(user.email)
  const { secret } = (await client.send('POST', '/api/mfa/setup', {})).data as { secret: string }
  const activationCode = totpNow(secret)
  const { recoveryCodes } = (await client.send('POST', '/api/mfa/activate', { code: activationCode })).data as { recoveryCodes: string[] }
  return { client, user, secret, activationCode, recoveryCodes }
}

/** Un relecteur connecté, arrivé il y a longtemps : ses approbations comptent. */
export async function loginReviewer(domain: 'HEALTH' | 'LEGAL' = 'HEALTH') {
  const user = await db.user.create({ data: { email: unknownEmail(), firstName: 'Camille', role: 'REVIEWER', staffStatus: 'ACTIVE', country: 'FR', timezone: 'Europe/Paris' } })
  await db.reviewer.create({ data: { userId: user.id, domains: [domain], joinedAt: new Date(Date.now() - 40 * 86_400_000) } })
  return loginDoula('DOULA', undefined, user)
}

/** Vieillit la dernière preuve d'identité, sans attendre dix minutes. */
export async function age(token: string, minutes = 11) {
  const key = `session:${sha256(token)}`
  const session = JSON.parse((await redis.get(key))!) as { loginAt: number }
  await redis.set(key, JSON.stringify({ ...session, loginAt: Date.now() - minutes * 60_000 }), 'KEEPTTL')
}

/** Permet deux demandes de connexion de suite pour la même adresse. */
export const forgetPace = (email: string) => redis.del(`login:pace:${keyedHash('email', email)}`)

export const unknownEmail = () => `${randomUUID()}@example.com`
