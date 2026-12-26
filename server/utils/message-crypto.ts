import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { getEnv } from './env'

/**
 * Seul endroit qui chiffre et ouvre un message. AES-256-GCM, avec une clé à part de la base : une sauvegarde volée ne se lit
 * pas. Ce que cela protège, et ne protège pas : docs/securite.md.
 */
interface Key { id: string, bytes: Buffer }
/** Empreinte d'une valeur aléatoire de 32 octets : elle désigne la clé sans rien en dire. */
const toKey = (value: string): Key => {
  const bytes = Buffer.from(value, 'base64')
  return { id: createHash('sha256').update('message-key\0').update(bytes).digest('hex').slice(0, 8), bytes }
}
export interface MessageKeys { current: Key, all: Key[] }
export function makeKeys(current: string, old?: string): MessageKeys {
  const keys = [toKey(current), ...old ? [toKey(old)] : []]
  return { current: keys[0]!, all: keys }
}
let cached: MessageKeys | undefined
export const useMessageKeys = (): MessageKeys => cached ??= makeKeys(getEnv().MESSAGE_KEY, getEnv().MESSAGE_KEY_OLD)

/** La clé ne correspond pas à ce qui est dans la base. Le texte de l'erreur ne contient ni message, ni clé. */
export class MessageKeyError extends Error {
  readonly code = 'message_key'
  constructor() {
    super('MESSAGE_KEY ne permet pas de lire les messages de cette base. Remettez la bonne clé : rien n\'est perdu.')
    this.name = 'MessageKeyError'
  }
}

export interface Sealed { sealed: string, keyId: string }
/** Lie le texte à sa place : recopié sur un autre message, ou chez une autre mère, il ne s'ouvre plus. */
export interface Place { id: string, motherId: string, doulaId: string }
const bind = ({ id, motherId, doulaId }: Place) => Buffer.from(`message\0${id}\0${motherId}\0${doulaId}`)

export function sealMessage(text: string, place: Place, keys = useMessageKeys()): Sealed {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keys.current.bytes, iv).setAAD(bind(place))
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return { sealed: `v1.${[iv, cipher.getAuthTag(), data].map(part => part.toString('base64url')).join('.')}`, keyId: keys.current.id }
}

export function openMessage({ sealed, keyId, ...place }: Sealed & Place, keys = useMessageKeys()): string {
  const key = keys.all.find(({ id }) => id === keyId)
  const [version, iv, tag, data] = sealed.split('.')
  if (!key || version !== 'v1' || !iv || !tag || !data) throw new MessageKeyError()
  try {
    const decipher = createDecipheriv('aes-256-gcm', key.bytes, Buffer.from(iv, 'base64url'), { authTagLength: 16 }).setAAD(bind(place)).setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
  }
  catch {
    // Modifié, déplacé, ou mauvaise clé : jamais un morceau de texte
    throw new MessageKeyError()
  }
}

type Db = PrismaClient | Prisma.TransactionClient
/** Avant chaque écriture : une mauvaise clé ajouterait des messages illisibles avec la bonne. */
export async function checkMessageKeys(db: Db, keys = useMessageKeys()): Promise<void> {
  if (await db.message.findFirst({ where: { keyId: { notIn: keys.all.map(({ id }) => id) } }, select: { id: true } })) throw new MessageKeyError()
}

/**
 * Chiffre à nouveau, par petits lots, ce qui est encore sous l'ancienne clé. Peut s'arrêter et reprendre : chaque message
 * garde le numéro de sa clé. Rien n'est écrit si une seule clé manque.
 */
export async function rekeyMessages(db: PrismaClient, keys = useMessageKeys(), batch = 200): Promise<number> {
  await checkMessageKeys(db, keys)
  let total = 0
  for (;;) {
    const rows = await db.message.findMany({ where: { keyId: { not: keys.current.id } }, take: batch, select: { id: true, motherId: true, doulaId: true, sealed: true, keyId: true } })
    if (!rows.length) return total
    for (const row of rows) {
      const next = sealMessage(openMessage(row, keys), row, keys)
      // Corrigé entre-temps par la mère : la ligne a changé, le prochain passage s'en occupe
      total += (await db.message.updateMany({ where: { id: row.id, sealed: row.sealed }, data: next })).count
    }
  }
}
