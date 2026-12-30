import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { keyedHash, randomToken, sha256 } from '../../server/utils/crypto'
import { attachLoginUser, cancelLogin, consumeCode, consumeLink, REQUEST_TTL, startLogin } from '../../server/utils/login-requests'
import { disconnect, redis } from './factories'

afterAll(disconnect)

const newEmail = () => `${randomUUID()}@example.com`
const pace = (email: string) => `login:pace:${keyedHash('email', email)}`

async function request(email: string, browser = randomToken(), userId: string | null = 'mere') {
  // Le délai entre deux envois a son propre test.
  await redis.hset(pace(email), 'last', 0)
  const login = await startLogin(redis, email, browser)
  if (login && userId) await attachLoginUser(redis, login.id, userId)
  return login && { ...login, browser }
}
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0')

describe('demandes de connexion', () => {
  it('le lien marche une fois, et annule le code', async () => {
    const login = (await request(newEmail()))!
    expect(await consumeLink(redis, login.token)).toMatchObject({ userId: 'mere' })
    expect(await consumeLink(redis, login.token)).toBeNull()
    expect(await consumeCode(redis, login.browser, login.code)).not.toMatchObject({ status: 'ok' })
  })

  it('le lien dit s\'il est ouvert dans le navigateur de la demande', async () => {
    const mine = (await request(newEmail()))!, other = (await request(newEmail()))!, unknown = (await request(newEmail()))!
    expect(await consumeLink(redis, mine.token, mine.browser)).toEqual({ userId: 'mere', isSameBrowser: true })
    expect(await consumeLink(redis, other.token, mine.browser)).toEqual({ userId: 'mere', isSameBrowser: false })
    expect(await consumeLink(redis, unknown.token)).toEqual({ userId: 'mere', isSameBrowser: false })
  })

  it('le code marche une fois, et annule le lien', async () => {
    const login = (await request(newEmail()))!
    expect(await consumeCode(redis, login.browser, login.code)).toEqual({ status: 'ok', userId: 'mere' })
    expect(await consumeCode(redis, login.browser, login.code)).toEqual({ status: 'expired' })
    expect(await consumeLink(redis, login.token)).toBeNull()
  })

  it('cinquante utilisations simultanées : une seule passe', async () => {
    const login = (await request(newEmail()))!
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => i % 2
      ? consumeLink(redis, login.token).then(found => found?.userId ?? null)
      : consumeCode(redis, login.browser, login.code).then(result => result.status === 'ok' ? result.userId : null)))
    expect(results.filter(Boolean)).toEqual(['mere'])
  })

  it('refuse le code dans un autre navigateur, sans gêner le bon', async () => {
    const login = (await request(newEmail()))!
    expect(await consumeCode(redis, randomToken(), login.code)).toEqual({ status: 'expired' })
    expect(await consumeCode(redis, login.browser, login.code)).toMatchObject({ status: 'ok' })
  })

  it('un voisin qui demande pour la même adresse ne peut pas utiliser le code de la mère', async () => {
    const email = newEmail()
    const mother = (await request(email))!
    const stranger = (await request(email))!
    expect(await consumeCode(redis, stranger.browser, mother.code)).toEqual({ status: 'wrong' })
  })

  it('cinq codes faux bloquent le code, même le bon ensuite, mais pas le lien', async () => {
    const login = (await request(newEmail()))!
    const statuses = []
    for (let i = 0; i < 5; i++) statuses.push((await consumeCode(redis, login.browser, wrong(login.code))).status)
    expect(statuses).toEqual(['wrong', 'wrong', 'wrong', 'wrong', 'blocked'])
    expect(await consumeCode(redis, login.browser, login.code)).toEqual({ status: 'blocked' })
    expect(await consumeLink(redis, login.token)).toMatchObject({ userId: 'mere' })
  })

  it('redemander depuis le même navigateur ne rend pas d\'essais sur l\'ancienne demande', async () => {
    const email = newEmail()
    const login = (await request(email))!
    for (let i = 0; i < 5; i++) await consumeCode(redis, login.browser, wrong(login.code))
    await request(email, login.browser)
    expect(await consumeCode(redis, login.browser, login.code)).toEqual({ status: 'wrong' })
  })

  it('l\'ancien code marche encore après un nouvel envoi', async () => {
    const email = newEmail()
    const first = (await request(email))!
    await request(email, first.browser)
    expect(await consumeCode(redis, first.browser, first.code)).toMatchObject({ status: 'ok' })
  })

  it('un inconnu remplit les trois places et use les codes : les liens reçus marchent toujours', async () => {
    const email = newEmail()
    const attacks = [(await request(email))!, (await request(email))!, (await request(email))!]
    for (const attack of attacks) for (let i = 0; i < 6; i++) await consumeCode(redis, attack.browser, wrong(attack.code))
    expect(await request(email)).toBeNull()
    expect(await consumeLink(redis, attacks[0]!.token)).toMatchObject({ userId: 'mere' })
    // La connexion réussie annule les autres et libère les places.
    expect(await consumeLink(redis, attacks[1]!.token)).toBeNull()
    expect(await request(email)).not.toBeNull()
  })

  it('vingt codes faux par jour : ensuite, seul le lien marche', async () => {
    const email = newEmail()
    for (let round = 0; round < 4; round++) {
      const attack = (await request(email))!
      for (let i = 0; i < 5; i++) await consumeCode(redis, attack.browser, wrong(attack.code))
      await cancelLogin(redis, attack.id)
    }
    const login = (await request(email))!
    expect(await consumeCode(redis, login.browser, login.code)).toEqual({ status: 'wrong' })
    expect(await consumeLink(redis, login.token)).toMatchObject({ userId: 'mere' })
  })

  it('espace les envois vers une même adresse, tant qu\'un lien est valable', async () => {
    const email = newEmail()
    const first = await startLogin(redis, email, randomToken())
    expect(first).not.toBeNull()
    expect(await startLogin(redis, email, randomToken())).toBeNull()
    await redis.hset(pace(email), 'last', Date.now() - 31_000)
    expect(await startLogin(redis, email, randomToken())).not.toBeNull()
    // Le troisième attend plus longtemps que le deuxième.
    await redis.hset(pace(email), 'last', Date.now() - 31_000)
    expect(await startLogin(redis, email, randomToken())).toBeNull()
  })

  it('n\'attend jamais quand la boîte ne contient aucun lien valable', async () => {
    const email = newEmail()
    const first = (await startLogin(redis, email, randomToken()))!
    await cancelLogin(redis, first.id) // l'e-mail n'est pas parti
    expect(await startLogin(redis, email, randomToken())).not.toBeNull()
  })

  it('expire après 10 minutes', async () => {
    const login = (await request(newEmail()))!
    const keys = [`login:request:${login.id}`, `login:link:${sha256(login.token)}`, `login:browser:${sha256(login.browser)}`]
    for (const key of keys) {
      const left = await redis.pttl(key)
      expect(left).toBeGreaterThan(REQUEST_TTL - 10_000)
      expect(left).toBeLessThanOrEqual(REQUEST_TTL)
      await redis.pexpire(key, 1)
    }
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(await consumeLink(redis, login.token)).toBeNull()
    expect(await consumeCode(redis, login.browser, login.code)).toEqual({ status: 'expired' })
  })

  it('un compte inconnu reçoit les mêmes réponses', async () => {
    const answers = async (userId: string | null) => {
      const email = newEmail()
      const login = (await request(email, undefined, userId))!
      const statuses = []
      for (let i = 0; i < 6; i++) statuses.push((await consumeCode(redis, login.browser, wrong(login.code))).status)
      return [...statuses, Boolean(await request(email, undefined, userId)), Boolean(await request(email, undefined, userId)), Boolean(await request(email, undefined, userId))]
    }
    expect(await answers(null)).toEqual(await answers('mere'))

    const ghost = (await request(newEmail(), undefined, null))!
    expect(await consumeLink(redis, ghost.token)).toBeNull()
    expect(await consumeCode(redis, ghost.browser, ghost.code)).toEqual({ status: 'wrong' })
  })

  it('Redis ne contient ni code, ni jeton, ni e-mail', async () => {
    const email = newEmail()
    const login = (await request(email))!
    const stored = JSON.stringify([login.id, await redis.hgetall(`login:request:${login.id}`), await redis.keys('login:*')])
    for (const secret of [email, login.token, login.browser]) expect(stored).not.toContain(secret)
    expect(Object.values(await redis.hgetall(`login:request:${login.id}`))).not.toContain(login.code)
  })
})
