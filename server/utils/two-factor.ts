import { randomBytes, randomInt, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import type { Redis } from 'ioredis'
import { Secret, TOTP } from 'otpauth'
import type { PrismaClient } from '../../prisma/generated/client'
import { decryptSecret, encryptSecret, sha256 } from './crypto'
import { closeAllSessions } from './sessions'

const PERIOD = 30
const SETUP_TTL = 15 * 60_000
export const RECOVERY_CODE_COUNT = 10
/** Ni 0, O, 1, I ou L : des codes faciles à recopier. 12 caractères, soit environ 59 bits. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

const totp = (secret: string, label = '') => new TOTP({
  issuer: 'YourFavoriteDoula', label, algorithm: 'SHA1', digits: 6, period: PERIOD, secret: Secret.fromBase32(secret),
})

/**
 * Secret proposé pendant l'activation, chiffré et lié à cette seule session. Recharger la page redonne le
 * même. Une autre session en reçoit un autre : personne ne peut préparer un secret pour la doula.
 */
export async function getSetupSecret(redis: Redis, sessionToken: string, userId: string): Promise<string> {
  const key = `mfa-setup:${sha256(sessionToken)}`
  const fresh = encryptSecret(new Secret({ size: 20 }).base32, `setup:${userId}`)
  await redis.set(key, fresh, 'PX', SETUP_TTL, 'NX')
  return decryptSecret(await redis.get(key) ?? fresh, `setup:${userId}`)
}

/** L'identité est confirmée pendant l'activation : la clé affichée reste valable dans la nouvelle session. */
export async function moveSetupSecret(redis: Redis, from: string, to: string): Promise<void> {
  const secret = await redis.getdel(`mfa-setup:${sha256(from)}`)
  if (secret) await redis.set(`mfa-setup:${sha256(to)}`, secret, 'PX', SETUP_TTL)
}

/** Après l'activation : la clé ne peut plus être affichée. */
export const forgetSetupSecret = (redis: Redis, sessionToken: string) => redis.del(`mfa-setup:${sha256(sessionToken)}`)

export const getSetupUri = (secret: string, email: string) => totp(secret, email).toString()

/** Renvoie l'intervalle du code, ou null. Accepte l'intervalle en cours et le précédent, pas le suivant. */
export function checkTotp(secret: string, code: string, now = Date.now()): number | null {
  const delta = totp(secret).validate({ token: code, timestamp: now, window: 1 })
  if (delta === null || delta > 0) return null
  return Math.floor(now / 1000 / PERIOD) + delta
}

/** Moins de 112 bits : l'ASVS 6.5.2 demande un algorithme lent, avec un sel. Un sel par compte. */
async function hashRecoveryCode(code: string, salt: string): Promise<string> {
  const hash = await promisify<string, Buffer, number, Buffer>(scrypt)(code.toUpperCase().replace(/[^A-Z0-9]/g, ''), Buffer.from(salt, 'base64url'), 32)
  return hash.toString('base64url')
}

function newRecoveryCode(): string {
  const letters = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  return letters.match(/.{4}/g)!.join('-')
}

/** Active la double authentification. Renvoie les codes de secours, à montrer une seule fois. */
export async function enableTwoFactor(db: PrismaClient, userId: string, secret: string, usedStep: number): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode)
  const recoverySalt = randomBytes(16).toString('base64url')
  const hashes = await Promise.all(codes.map(code => hashRecoveryCode(code, recoverySalt)))
  // Échoue si elle est déjà active : la remplacer passe par la commande serveur.
  await db.twoFactor.create({
    data: {
      userId,
      encryptedSecret: encryptSecret(secret, userId),
      lastUsedStep: usedStep,
      recoverySalt,
      recoveryCodes: { create: hashes.map(codeHash => ({ codeHash })) },
    },
  })
  return codes
}

/** La condition sur l'intervalle est dans la mise à jour : deux envois simultanés du même code, un seul passe. */
export async function consumeTotp(db: PrismaClient, userId: string, code: string, now = Date.now()): Promise<boolean> {
  const factor = await db.twoFactor.findUnique({ where: { userId }, select: { encryptedSecret: true } })
  if (!factor) return false
  const step = checkTotp(decryptSecret(factor.encryptedSecret, userId), code, now)
  if (step === null) return false
  const { count } = await db.twoFactor.updateMany({ where: { userId, lastUsedStep: { lt: step } }, data: { lastUsedStep: step } })
  return count === 1
}

export async function consumeRecoveryCode(db: PrismaClient, userId: string, code: string): Promise<boolean> {
  const factor = await db.twoFactor.findUnique({ where: { userId }, select: { recoverySalt: true } })
  if (!factor) return false
  const codeHash = await hashRecoveryCode(code, factor.recoverySalt)
  const { count } = await db.recoveryCode.updateMany({ where: { userId, codeHash, usedAt: null }, data: { usedAt: new Date() } })
  return count === 1
}

/** Vérifie le code de l'application ou un code de secours, une seule fois. */
export function consumeFactor(db: PrismaClient, userId: string, input: { code: string } | { recoveryCode: string }): Promise<boolean> {
  return 'code' in input ? consumeTotp(db, userId, input.code) : consumeRecoveryCode(db, userId, input.recoveryCode)
}

/** Choix d'une mère. La doula ne passe jamais par ici : la route exige le rôle MOTHER, et la requête aussi. */
export async function disableTwoFactor(db: PrismaClient, userId: string): Promise<void> {
  await db.twoFactor.deleteMany({ where: { userId, user: { role: 'MOTHER' } } })
}

/** Téléphone perdu. Appelée seulement par « pnpm mfa:reset ». Pour une doula, voir aussi resetDoulaFactor() dans doulas.ts. */
export async function resetTwoFactor(db: PrismaClient, redis: Redis, userId: string): Promise<boolean> {
  // Avant : si Redis est arrêté, rien ne change. Après : une session ouverte entre-temps est coupée aussi.
  await closeAllSessions(redis, userId)
  const { count } = await db.twoFactor.deleteMany({ where: { userId } })
  await closeAllSessions(redis, userId)
  return count === 1
}
