import { Secret, TOTP } from 'otpauth'
import { afterAll, describe, expect, it } from 'vitest'
import { decryptSecret, encryptSecret, randomToken } from '../../server/utils/crypto'
import { createSession, readSession } from '../../server/utils/sessions'
import { checkTotp, consumeRecoveryCode, consumeTotp, enableTwoFactor, getSetupSecret, getSetupUri, resetTwoFactor } from '../../server/utils/two-factor'
import { createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const NOW = Date.UTC(2027, 0, 11, 9, 0, 10)
const STEP = 30_000
const newSecret = () => new Secret({ size: 20 }).base32
const codeAt = (secret: string, time: number) => new TOTP({ secret: Secret.fromBase32(secret) }).generate({ timestamp: time })

async function createDoula() {
  const { id } = await createUser('DOULA')
  const secret = newSecret()
  const codes = await enableTwoFactor(db, id, secret, checkTotp(secret, codeAt(secret, NOW), NOW)!)
  return { id, secret, codes }
}

describe('codes de l\'application', () => {
  it('accepte l\'intervalle en cours et le précédent seulement', () => {
    const secret = newSecret()
    const step = Math.floor(NOW / STEP)
    expect(checkTotp(secret, codeAt(secret, NOW), NOW)).toBe(step)
    expect(checkTotp(secret, codeAt(secret, NOW - STEP), NOW)).toBe(step - 1)
    expect(checkTotp(secret, codeAt(secret, NOW - 2 * STEP), NOW)).toBeNull()
    expect(checkTotp(secret, codeAt(secret, NOW + STEP), NOW)).toBeNull()
  })

  it('un code ne sert qu\'une fois, même envoyé vingt fois en même temps', async () => {
    const { id, secret } = await createDoula()
    // Le code de l'activation a déjà servi.
    expect(await consumeTotp(db, id, codeAt(secret, NOW), NOW)).toBe(false)
    const later = NOW + STEP
    const results = await Promise.all(Array.from({ length: 20 }, () => consumeTotp(db, id, codeAt(secret, later), later)))
    expect(results.filter(Boolean)).toHaveLength(1)
    // Le précédent, encore dans la fenêtre, est refusé après un plus récent.
    expect(await consumeTotp(db, id, codeAt(secret, NOW), later)).toBe(false)
  })

  it('refuse le code d\'une autre doula', async () => {
    const [awa, other] = [await createDoula(), await createDoula()]
    expect(await consumeTotp(db, awa.id, codeAt(other.secret, NOW + STEP), NOW + STEP)).toBe(false)
  })
})

describe('codes de secours', () => {
  it('dix codes, un seul usage chacun, seulement pour leur compte', async () => {
    const [awa, other] = [await createDoula(), await createDoula()]
    expect(new Set(awa.codes).size).toBe(10)
    expect(await consumeRecoveryCode(db, other.id, awa.codes[0]!)).toBe(false)
    const results = await Promise.all(Array.from({ length: 8 }, () => consumeRecoveryCode(db, awa.id, awa.codes[0]!)))
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await consumeRecoveryCode(db, awa.id, awa.codes[1]!.toLowerCase().replaceAll('-', ' '))).toBe(true)
  })

  it('la base ne contient ni secret ni code lisible', async () => {
    const { id, secret, codes } = await createDoula()
    const row = await db.twoFactor.findUniqueOrThrow({ where: { userId: id }, include: { recoveryCodes: true } })
    const stored = JSON.stringify(row)
    for (const value of [secret, ...codes, ...codes.map(code => code.replaceAll('-', ''))]) expect(stored).not.toContain(value)
  })
})

describe('activation et perte du téléphone', () => {
  it('le secret proposé est propre à une session', async () => {
    const { id } = await createUser('DOULA')
    const [mine, stranger] = [randomToken(), randomToken()]
    const secret = await getSetupSecret(redis, mine, id)
    expect(await getSetupSecret(redis, mine, id)).toBe(secret)
    expect(await getSetupSecret(redis, stranger, id)).not.toBe(secret)
    expect(getSetupUri(secret, 'awa@example.com')).toContain(`secret=${secret}`)
  })

  it('ne remplace jamais une double authentification active', async () => {
    const { id } = await createDoula()
    await expect(enableTwoFactor(db, id, newSecret(), 1)).rejects.toMatchObject({ code: 'P2002' })
  })

  it('la réinitialisation retire tout et coupe les sessions', async () => {
    const { id, codes } = await createDoula()
    const { token } = await createSession(redis, { userId: id, role: 'DOULA', stage: 'full' })
    expect(await resetTwoFactor(db, redis, id)).toBe(true)
    expect(await readSession(redis, token)).toBeNull()
    expect(await db.recoveryCode.count({ where: { userId: id } })).toBe(0)
    expect(await consumeRecoveryCode(db, id, codes[0]!)).toBe(false)
    expect(await resetTwoFactor(db, redis, id)).toBe(false)
  })

  it('un secret chiffré ne s\'ouvre que pour son compte, et refuse d\'être modifié', () => {
    const encrypted = encryptSecret('SECRET', 'awa')
    expect(decryptSecret(encrypted, 'awa')).toBe('SECRET')
    expect(() => decryptSecret(encrypted, 'autre')).toThrow()
    const parts = encrypted.split('.')
    parts[3] = Buffer.from('AUTRES').toString('base64url')
    expect(() => decryptSecret(parts.join('.'), 'awa')).toThrow()
  })
})
