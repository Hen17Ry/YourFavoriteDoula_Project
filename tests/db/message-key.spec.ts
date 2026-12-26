import { randomBytes, randomUUID } from 'node:crypto'
import { PrismaPg } from '@prisma/adapter-pg'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { PrismaClient } from '../../prisma/generated/client'
import { checkMessageKeys, makeKeys, MessageKeyError, openMessage, rekeyMessages, sealMessage } from '../../server/utils/message-crypto'
import { getTestDatabaseUrl } from './database'

/** Une copie vide de la table, à part : changer la clé de tous les messages gênerait les autres tests, qui tournent en même temps. */
const url = getTestDatabaseUrl(process.env)
const main = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }, { schema: 'key_test' }) })
beforeAll(async () => {
  await main.$executeRaw`CREATE SCHEMA IF NOT EXISTS key_test`
  await main.$executeRaw`CREATE TABLE IF NOT EXISTS key_test.messages (LIKE public.messages INCLUDING ALL)`
})
beforeEach(() => db.message.deleteMany())
afterAll(async () => {
  await main.$executeRaw`DROP TABLE key_test.messages`
  await main.$executeRaw`DROP SCHEMA key_test`
  await Promise.all([main.$disconnect(), db.$disconnect()])
})

const [first, second, wrong] = [1, 2, 3].map(() => randomBytes(32).toString('base64')) as [string, string, string]
const write = (n: number, value: string) => Promise.all(Array.from({ length: n }, (_, i) => {
  const place = { id: randomUUID(), motherId: randomUUID(), doulaId: randomUUID() }
  return db.message.create({ data: { ...place, senderId: place.motherId, sendId: randomUUID(), ...sealMessage(`Message ${i}`, place, makeKeys(value)) } })
}))
const read = async (value: string, old?: string) => (await db.message.findMany()).map(row => openMessage(row, makeKeys(value, old))).sort()

it('changer de clé, par petits lots : tout se lit avec la nouvelle seule, rien n\'est perdu', async () => {
  await write(25, first)
  const texts = await read(first)
  // Pendant le changement, le site lit les deux
  expect(await read(second, first)).toEqual(texts)
  expect(await rekeyMessages(db, makeKeys(second, first), 7)).toBe(25)
  expect(await read(second)).toEqual(texts)
  await expect(read(first)).rejects.toThrow(MessageKeyError)
  expect(await rekeyMessages(db, makeKeys(second, first), 7)).toBe(0)
})

it('arrêté au milieu, il reprend où il en était', async () => {
  await write(10, first)
  let writes = 0
  const failing = new Proxy(db, { get: (target, name) => name !== 'message'
    ? Reflect.get(target, name)
    : new Proxy(target.message, { get: (table, method) => method !== 'updateMany'
        ? Reflect.get(table, method)
        : (args: Parameters<typeof table.updateMany>[0]) => {
            if (++writes > 4) throw new Error('coupure')
            return table.updateMany(args)
          } }) })
  await expect(rekeyMessages(failing, makeKeys(second, first))).rejects.toThrow('coupure')
  expect(await read(second, first)).toHaveLength(10)
  expect(await rekeyMessages(db, makeKeys(second, first))).toBe(6)
  expect(await read(second)).toHaveLength(10)
})

it('fausse clé : rien n\'est écrit ni changé, et la bonne clé remise lit tout', async () => {
  await write(3, first)
  const rows = await db.message.findMany({ orderBy: { id: 'asc' } })
  await expect(checkMessageKeys(db, makeKeys(wrong))).rejects.toThrow(/Remettez la bonne clé/)
  await expect(rekeyMessages(db, makeKeys(second, wrong))).rejects.toThrow(MessageKeyError)
  expect(await db.message.findMany({ orderBy: { id: 'asc' } })).toEqual(rows)
  await checkMessageKeys(db, makeKeys(first))
  expect(await read(first)).toHaveLength(3)
})
