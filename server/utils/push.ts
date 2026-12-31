import { createECDH, createPrivateKey, sign } from 'node:crypto'
import type { Redis } from 'ioredis'
import type { PrismaClient } from '../../prisma/generated/client'
import { getEnv } from './env'
import { spendPushPermit } from './may-send'
import type { Permit } from './may-send'
import { isSessionOpen } from './sessions'

/**
 * Les seuls services de notification des navigateurs. Une adresse vient du téléphone, donc de n'importe qui : sans cette
 * liste, le serveur pourrait être envoyé vers une machine interne.
 */
const HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com']
const PARENTS = ['.push.apple.com', '.notify.windows.com']
export function isPushAddress(value: string): boolean {
  if (value.length > 1000 || !URL.canParse(value)) return false
  const { protocol, hostname, port, username, password, hash } = new URL(value)
  return protocol === 'https:' && !port && !username && !password && !hash && (HOSTS.includes(hostname) || PARENTS.some(parent => hostname.endsWith(parent)))
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const HOUR = 60 * 60_000

/** Signature VAPID (RFC 8292), avec les outils de Node. `secret` : 32 octets en base64, comme les autres clés. */
export function makePushSigner(secret: string, subject: string) {
  const curve = createECDH('prime256v1')
  curve.setPrivateKey(Buffer.from(secret, 'base64'))
  const point = curve.getPublicKey(), publicKey = point.toString('base64url')
  const key = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: Buffer.from(secret, 'base64').toString('base64url'), x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } })
  const known = new Map<string, { value: string, until: number }>()
  return {
    publicKey,
    /** Une signature par service, gardée quelques heures : Apple refuse un jeton refait trop souvent. */
    authorize(address: string, now = Date.now()): string {
      const { origin } = new URL(address), found = known.get(origin)
      if (found && found.until > now) return found.value
      const body = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode({ aud: origin, exp: Math.floor((now + 12 * HOUR) / 1000), sub: subject })}`
      const value = `vapid t=${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${publicKey}`
      known.set(origin, { value, until: now + 6 * HOUR })
      return value
    },
  }
}
export type PushSigner = ReturnType<typeof makePushSigner>

let signer: PushSigner | null | undefined
/** Null : pas de clé. Les notifications ne sont alors pas proposées, et l'e-mail reste. */
export function usePushSigner(): PushSigner | null {
  if (signer !== undefined) return signer
  const { PUSH_KEY, APP_URL } = getEnv()
  return signer = PUSH_KEY ? makePushSigner(PUSH_KEY, APP_URL) : null
}

/** Attache cet appareil à cette session. Une adresse déjà connue change de compte : un téléphone prêté ne garde pas l'ancien. */
export async function savePush(db: PrismaClient, userId: string, sessionId: string, endpoint: string): Promise<void> {
  await db.pushSubscription.upsert({ where: { endpoint }, create: { userId, sessionId, endpoint }, update: { userId, sessionId } })
}

/** Retire les appareils déconnectés. Appelée après chaque fermeture de session, et avant chaque envoi. */
export async function dropClosedPush(db: PrismaClient, redis: Redis, userId: string): Promise<void> {
  const rows = await db.pushSubscription.findMany({ where: { userId }, select: { id: true, sessionId: true } })
  const closed: string[] = []
  for (const { id, sessionId } of rows) if (!await isSessionOpen(redis, userId, sessionId)) closed.push(id)
  if (closed.length) await db.pushSubscription.deleteMany({ where: { id: { in: closed } } })
}

interface PushOptions { db: PrismaClient, redis: Redis, signer: PushSigner | null, request?: typeof fetch }
/** Un rappel juste avant l'heure : tout de suite, ou plus du tout. */
const isSoon = ({ type }: Permit) => type.endsWith(':SOON')

/**
 * Prévient chaque appareil encore connecté. Le message est vide : le texte, toujours le même, est écrit dans /sw.js. Aucun
 * service ne reçoit donc ni prénom, ni contenu. True : un appareil l'a reçu, ou peut-être ; l'e-mail ne part alors pas en double.
 */
export async function sendPush(userId: string, permit: Permit, { db, redis, signer, request = fetch }: PushOptions): Promise<boolean> {
  spendPushPermit(permit, userId)
  if (!signer) return false
  await dropClosedPush(db, redis, userId)
  let isReceived = false
  for (const { id, endpoint } of await db.pushSubscription.findMany({ where: { userId } })) {
    if (!isPushAddress(endpoint)) continue
    try {
      const { ok, status } = await request(endpoint, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000),
        headers: { 'Authorization': signer.authorize(endpoint), 'TTL': isSoon(permit) ? '600' : '43200', 'Urgency': isSoon(permit) ? 'high' : 'normal', 'Content-Length': '0' },
      })
      if (ok) isReceived = true
      else if (status === 404 || status === 410) await db.pushSubscription.deleteMany({ where: { id } })
    }
    catch (error) {
      // Sans connexion, rien n'est parti. Coupé en route, peut-être : dans le doute, il compte comme reçu.
      const code = (error as { cause?: { code?: unknown } } | null)?.cause?.code
      if (!['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT'].includes(String(code))) isReceived = true
    }
  }
  return isReceived
}
