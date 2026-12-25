import { randomInt } from 'node:crypto'
import type { Redis } from 'ioredis'
import { decryptSecret, encryptSecret, keyedHash, randomToken, sha256 } from './crypto'
import { REQUEST_TTL } from './login-requests'

const MAX_TRIES = 5
const identityKey = (sessionToken: string) => `identity:${sha256(sessionToken)}`
const hashCode = (sessionToken: string, code: string) => keyedHash('code', `identity:${sha256(sessionToken)}:${code}`)

/** Code envoyé par e-mail à une personne déjà connectée. Lié à cette seule session. */
export async function startIdentityCheck(redis: Redis, sessionToken: string): Promise<string> {
  const code = String(randomInt(1_000_000)).padStart(6, '0')
  const key = identityKey(sessionToken)
  await redis.multi().del(key).hset(key, 'code', hashCode(sessionToken, code), 'tries', 0).pexpire(key, REQUEST_TTL).exec()
  return code
}

const USE_CODE = `
local code = redis.call('HGET', KEYS[1], 'code')
if not code then return 0 end
if code == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
if redis.call('HINCRBY', KEYS[1], 'tries', 1) >= tonumber(ARGV[2]) then redis.call('DEL', KEYS[1]) end
return 0`

export async function consumeIdentityCode(redis: Redis, sessionToken: string, code: string): Promise<boolean> {
  return await redis.eval(USE_CODE, 1, identityKey(sessionToken), hashCode(sessionToken, code), MAX_TRIES) === 1
}

const changeKey = (userId: string) => `email-change:${userId}`

/** Une seule demande en attente par compte : la nouvelle remplace l'ancienne. L'adresse est gardée chiffrée. */
export async function startEmailChange(redis: Redis, userId: string, email: string): Promise<string> {
  const token = randomToken()
  await redis.multi().del(changeKey(userId))
    .hset(changeKey(userId), 'link', sha256(token), 'email', encryptSecret(email, `email:${userId}`))
    .pexpire(changeKey(userId), REQUEST_TTL).exec()
  return token
}

const USE_CHANGE = `
if redis.call('HGET', KEYS[1], 'link') ~= ARGV[1] then return false end
local email = redis.call('HGET', KEYS[1], 'email')
redis.call('DEL', KEYS[1])
return email`

/** Renvoie la nouvelle adresse, une seule fois. Le lien ne marche que pour le compte qui l'a demandé. */
export async function consumeEmailChange(redis: Redis, userId: string, token: string): Promise<string | null> {
  const email = await redis.eval(USE_CHANGE, 1, changeKey(userId), sha256(token)) as string | null
  return email && decryptSecret(email, `email:${userId}`)
}
