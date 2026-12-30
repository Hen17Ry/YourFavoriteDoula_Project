import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { getEnv } from './env'

/** 32 octets aléatoires, écrits en 43 caractères. */
export const randomToken = () => randomBytes(32).toString('base64url')

/** Pour une valeur aléatoire de 32 octets : impossible à deviner, donc sans clé. */
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** Pour une valeur devinable (code, e-mail, adresse IP) : inutilisable sans AUTH_KEY. */
export function keyedHash(purpose: 'code' | 'email' | 'ip' | 'hold', value: string): string {
  return createHmac('sha256', Buffer.from(getEnv().AUTH_KEY, 'base64')).update(`${purpose}\0${value}`).digest('hex')
}

/** AES-256-GCM. `owner` lie le secret à son compte : copié sur une autre ligne, il ne s'ouvre plus. */
export function encryptSecret(secret: string, owner: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(getEnv().TOTP_KEY, 'base64'), iv).setAAD(Buffer.from(owner))
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), data].map(part => typeof part === 'string' ? part : part.toString('base64url')).join('.')
}

export function decryptSecret(encrypted: string, owner: string): string {
  const [version, iv, tag, data] = encrypted.split('.')
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Secret chiffré illisible')
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(getEnv().TOTP_KEY, 'base64'), Buffer.from(iv, 'base64url'), { authTagLength: 16 })
    .setAAD(Buffer.from(owner))
    .setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
}
