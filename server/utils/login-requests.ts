import { randomInt, randomUUID } from 'node:crypto'
import type { Redis } from 'ioredis'
import { keyedHash, randomToken, sha256 } from './crypto'

/**
 * Demandes de connexion, gardées 10 minutes dans Redis.
 *
 * - Un e-mail inconnu suit exactement le même chemin, avec une demande sans compte. Aucune réponse ne le dit.
 * - Cinq codes faux bloquent le code d'une demande, jamais son lien : sinon, un inconnu pourrait annuler
 *   les liens d'une mère.
 * - Un nouvel envoi n'est refusé que si un lien encore valable est déjà dans la boîte de la personne.
 */
export const REQUEST_TTL = 10 * 60_000
export const MAX_ACTIVE_REQUESTS = 3
export const MAX_CODE_TRIES = 5
/** Codes faux par compte et par jour. Au-delà, seul le lien marche : on ne peut pas tout essayer. */
export const MAX_DAILY_MISSES = 20
/** Attente avant le 2e, 3e, 4e envoi… vers la même adresse, tant qu'un lien reste valable. */
const SEND_DELAYS = [0, 30_000, 2 * 60_000, 5 * 60_000, 10 * 60_000]

const NOW = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)`

/** Une connexion réussie annule toutes les demandes du compte. */
const FINISH = `
local function finish(email)
  local active = 'login:active:' .. email
  for _, id in ipairs(redis.call('ZRANGE', active, 0, -1)) do
    local link = redis.call('HGET', 'login:request:' .. id, 'link')
    if link then redis.call('DEL', 'login:link:' .. link) end
    redis.call('DEL', 'login:request:' .. id)
  end
  redis.call('DEL', active, 'login:pace:' .. email)
end`

const START = `${NOW}
local id, email, browser, code, link, ttl = ARGV[1], ARGV[2], ARGV[3], ARGV[4], ARGV[5], tonumber(ARGV[6])
local active, pace, seen = 'login:active:' .. email, 'login:pace:' .. email, 'login:browser:' .. browser
redis.call('DEL', seen)
redis.call('HSET', seen, 'email', email, 'tries', 0)
redis.call('PEXPIRE', seen, ttl)

redis.call('ZREMRANGEBYSCORE', active, '-inf', now)
local count = redis.call('ZCARD', active)
if count > 0 then
  local sent = tonumber(redis.call('HGET', pace, 'sent') or '0')
  local last = tonumber(redis.call('HGET', pace, 'last') or '0')
  if count >= tonumber(ARGV[7]) then return 0 end
  if now - last < tonumber(ARGV[8 + math.min(sent, #ARGV - 8)]) then return 0 end
end
redis.call('HSET', 'login:request:' .. id, 'email', email, 'browser', browser, 'code', code, 'link', link, 'tries', 0)
redis.call('PEXPIRE', 'login:request:' .. id, ttl)
redis.call('SET', 'login:link:' .. link, id, 'PX', ttl)
redis.call('ZADD', active, now + ttl, id)
redis.call('PEXPIRE', active, ttl)
redis.call('HINCRBY', pace, 'sent', 1)
redis.call('HSET', pace, 'last', now)
redis.call('PEXPIRE', pace, 86400000)
return 1`

const ATTACH = `
if redis.call('EXISTS', 'login:request:' .. ARGV[1]) == 0 then return 0 end
redis.call('HSET', 'login:request:' .. ARGV[1], 'user', ARGV[2], 'next', ARGV[3])
return 1`

/** Le dernier choix fait dans ce navigateur remplace le précédent. Les demandes d'un autre navigateur ne bougent pas. */
const RETARGET = `
for _, id in ipairs(redis.call('ZRANGE', 'login:active:' .. ARGV[1], 0, -1)) do
  local request = 'login:request:' .. id
  if redis.call('HGET', request, 'browser') == ARGV[2] then redis.call('HSET', request, 'user', ARGV[3]) end
end`

const CANCEL = `
local request = 'login:request:' .. ARGV[1]
local email, link = redis.call('HGET', request, 'email'), redis.call('HGET', request, 'link')
if email then
  redis.call('ZREM', 'login:active:' .. email, ARGV[1])
  redis.call('DEL', request, 'login:link:' .. link)
end`

const USE_LINK = `${FINISH}
local id = redis.call('GET', 'login:link:' .. ARGV[1])
if not id then return false end
local request = 'login:request:' .. id
local user, email, browser, next = redis.call('HGET', request, 'user'), redis.call('HGET', request, 'email'), redis.call('HGET', request, 'browser'), redis.call('HGET', request, 'next')
if not user then return false end
finish(email)
return {user, browser, next or ''}`

const USE_CODE = `${FINISH}
local browser, code, maxTries, maxMisses = ARGV[1], ARGV[2], tonumber(ARGV[3]), tonumber(ARGV[4])
local seen = 'login:browser:' .. browser
local email = redis.call('HGET', seen, 'email')
if not email then return {'expired'} end
local tries = redis.call('HINCRBY', seen, 'tries', 1)
if tries > maxTries then return {'blocked'} end

local misses = 'login:misses:' .. email
local open = tonumber(redis.call('GET', misses) or '0') < maxMisses
local mine = false
for _, id in ipairs(redis.call('ZRANGE', 'login:active:' .. email, 0, -1)) do
  local request = 'login:request:' .. id
  if redis.call('HGET', request, 'browser') == browser then
    mine = true
    local user = redis.call('HGET', request, 'user')
    if open and user and tonumber(redis.call('HGET', request, 'tries')) < maxTries and redis.call('HGET', request, 'code') == code then
      finish(email)
      redis.call('DEL', seen)
      return {'ok', user}
    end
    redis.call('HINCRBY', request, 'tries', 1)
  end
end
if mine and redis.call('INCR', misses) == 1 then redis.call('PEXPIRE', misses, 86400000) end
return {tries == maxTries and 'blocked' or 'wrong'}`

export interface NewLogin {
  id: string
  code: string
  token: string
}

/** Le code est lié au navigateur : la même suite de chiffres ne vaut rien ailleurs. */
const hashCode = (browserHash: string, code: string) => keyedHash('code', `${browserHash}:${code}`)

/** Renvoie null si aucun e-mail ne doit partir : un lien valable est déjà dans la boîte. */
export async function startLogin(redis: Redis, email: string, browserId: string): Promise<NewLogin | null> {
  const login = { id: randomUUID(), code: String(randomInt(1_000_000)).padStart(6, '0'), token: randomToken() }
  const browser = sha256(browserId)
  const created = await redis.eval(START, 0, login.id, keyedHash('email', email), browser, hashCode(browser, login.code),
    sha256(login.token), REQUEST_TTL, MAX_ACTIVE_REQUESTS, ...SEND_DELAYS)
  return created === 1 ? login : null
}

/** Relie la demande à son compte, et à la page demandée : le lien de l'e-mail y mène aussi. Renvoie false si elle a expiré entre-temps. */
export async function attachLoginUser(redis: Redis, id: string, userId: string, returnTo = ''): Promise<boolean> {
  return await redis.eval(ATTACH, 0, id, userId, returnTo) === 1
}

export async function retargetLogin(redis: Redis, email: string, browserId: string, value: string): Promise<void> {
  await redis.eval(RETARGET, 0, keyedHash('email', email), sha256(browserId), value)
}

/** Si l'e-mail n'est pas parti : la demande ne doit pas compter. */
export async function cancelLogin(redis: Redis, id: string): Promise<void> {
  await redis.eval(CANCEL, 0, id)
}

/** Annule toutes les demandes d'une adresse : elle a changé, ou son compte est supprimé. */
export async function cancelAllLogins(redis: Redis, email: string): Promise<void> {
  const hash = keyedHash('email', email)
  await redis.eval(`${FINISH}\nfinish(ARGV[1])\nredis.call('DEL', 'login:misses:' .. ARGV[1])`, 0, hash)
}

/** Renvoie l'identifiant du compte, une seule fois. `isSameBrowser` : ouvert dans le navigateur qui a fait la demande. */
export async function consumeLink(redis: Redis, token: string, browserId?: string): Promise<{ userId: string, isSameBrowser: boolean, returnTo?: string } | null> {
  const found = await redis.eval(USE_LINK, 0, sha256(token)) as [string, string, string] | null
  return found && { userId: found[0], isSameBrowser: browserId !== undefined && sha256(browserId) === found[1], ...found[2] ? { returnTo: found[2] } : {} }
}

export type CodeResult = { status: 'ok', userId: string } | { status: 'wrong' | 'blocked' | 'expired' }

export async function consumeCode(redis: Redis, browserId: string, code: string): Promise<CodeResult> {
  const browser = sha256(browserId)
  const [status, userId] = await redis.eval(USE_CODE, 0, browser, hashCode(browser, code), MAX_CODE_TRIES, MAX_DAILY_MISSES) as [CodeResult['status'], string?]
  return status === 'ok' ? { status, userId: userId! } : { status }
}
