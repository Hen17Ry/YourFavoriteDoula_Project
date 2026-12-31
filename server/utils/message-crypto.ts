import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { getEnv } from './env'

/**
 * Seul endroit qui chiffre et ouvre un message, un plan ou un rendez-vous médical. AES-256-GCM, avec une clé à part de la base : une sauvegarde volée ne se lit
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

function sealText(text: string, place: Buffer, keys: MessageKeys): Sealed {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keys.current.bytes, iv).setAAD(place)
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return { sealed: `v1.${[iv, cipher.getAuthTag(), data].map(part => part.toString('base64url')).join('.')}`, keyId: keys.current.id }
}

function openText({ sealed, keyId }: Sealed, place: Buffer, keys: MessageKeys): string {
  const key = keys.all.find(({ id }) => id === keyId)
  const [version, iv, tag, data] = sealed.split('.')
  if (!key || version !== 'v1' || !iv || !tag || !data) throw new MessageKeyError()
  try {
    const decipher = createDecipheriv('aes-256-gcm', key.bytes, Buffer.from(iv, 'base64url'), { authTagLength: 16 }).setAAD(place).setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
  }
  catch {
    // Modifié, déplacé, ou mauvaise clé : jamais un morceau de texte
    throw new MessageKeyError()
  }
}

export const sealMessage = (text: string, place: Place, keys = useMessageKeys()): Sealed => sealText(text, bind(place), keys)
export const openMessage = ({ sealed, keyId, ...place }: Sealed & Place, keys = useMessageKeys()): string => openText({ sealed, keyId }, bind(place), keys)

/** « Mon carnet » : un plan, un rendez-vous médical ou une question ; et la clé d'un enregistrement. Lié à sa ligne, à sa table et à sa mère. */
export interface NotePlace { table: 'plan' | 'visit' | 'question' | 'recording', id: string, userId: string }
const bindNote = ({ table, id, userId }: NotePlace) => Buffer.from(`${table}\0${id}\0${userId}`)
export const sealNote = (body: object, place: NotePlace, keys = useMessageKeys()): Sealed => sealText(JSON.stringify(body), bindNote(place), keys)
export const openNote = <T extends object>({ sealed, keyId, ...place }: Sealed & NotePlace, keys = useMessageKeys()): T => JSON.parse(openText({ sealed, keyId }, bindNote(place), keys)) as T

type Db = PrismaClient | Prisma.TransactionClient
/** Avant chaque écriture : une mauvaise clé ajouterait des textes illisibles avec la bonne. */
export async function checkMessageKeys(db: Db, keys = useMessageKeys()): Promise<void> {
  const unknown = { where: { keyId: { notIn: keys.all.map(({ id }) => id) } }, select: { id: true } }
  if (await db.message.findFirst(unknown) ?? await db.plan.findFirst(unknown) ?? await db.medicalVisit.findFirst(unknown) ?? await db.callQuestion.findFirst(unknown) ?? await db.recording.findFirst(unknown)) throw new MessageKeyError()
}

/**
 * Chiffre à nouveau, par petits lots, ce qui est encore sous l'ancienne clé. Peut s'arrêter et reprendre : chaque texte
 * garde le numéro de sa clé. Rien n'est écrit si une seule clé manque.
 */
export async function rekeyMessages(db: PrismaClient, keys = useMessageKeys(), batch = 200): Promise<number> {
  await checkMessageKeys(db, keys)
  let total = 0
  for (;;) {
    const rows = await db.message.findMany({ where: { keyId: { not: keys.current.id } }, take: batch, select: { id: true, motherId: true, doulaId: true, sealed: true, keyId: true } })
    if (!rows.length) break
    for (const row of rows) {
      const next = sealMessage(openMessage(row, keys), row, keys)
      // Corrigé entre-temps par la mère : la ligne a changé, le prochain passage s'en occupe
      total += (await db.message.updateMany({ where: { id: row.id, sealed: row.sealed }, data: next })).count
    }
  }
  const old = { where: { keyId: { not: keys.current.id } }, take: batch, select: { id: true, userId: true, sealed: true, keyId: true, updatedAt: true } }
  const renew = (table: NotePlace['table'], { id, userId, sealed, keyId }: { id: string, userId: string } & Sealed) => sealNote(openNote({ table, id, userId, sealed, keyId }, keys), { table, id, userId }, keys)
  // `updatedAt` reste celui de la mère : changer la clé n'est pas une correction
  for (let rows; (rows = await db.plan.findMany(old)).length;) {
    for (const row of rows) total += (await db.plan.updateMany({ where: { id: row.id, sealed: row.sealed }, data: { ...renew('plan', row), updatedAt: row.updatedAt } })).count
  }
  for (let rows; (rows = await db.medicalVisit.findMany(old)).length;) {
    for (const row of rows) total += (await db.medicalVisit.updateMany({ where: { id: row.id, sealed: row.sealed }, data: { ...renew('visit', row), updatedAt: row.updatedAt } })).count
  }
  const plain = { ...old, select: { id: true, userId: true, sealed: true, keyId: true } }
  for (let rows; (rows = await db.callQuestion.findMany(plain)).length;) {
    for (const row of rows) total += (await db.callQuestion.updateMany({ where: { id: row.id, sealed: row.sealed }, data: renew('question', row) })).count
  }
  for (let rows; (rows = await db.recording.findMany({ where: old.where, take: batch, select: { id: true, motherId: true, sealedKey: true, keyId: true } })).length;) {
    for (const { id, motherId, sealedKey, keyId } of rows) {
      const next = renew('recording', { id, userId: motherId, sealed: sealedKey!, keyId: keyId! })
      total += (await db.recording.updateMany({ where: { id, sealedKey }, data: { sealedKey: next.sealed, keyId: next.keyId } })).count
    }
  }
  return total
}
