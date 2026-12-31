import { randomBytes, randomUUID } from 'node:crypto'
import { PrismaPg } from '@prisma/adapter-pg'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { PrismaClient } from '../../prisma/generated/client'
import { checkMessageKeys, makeKeys, MessageKeyError, openMessage, openNote, rekeyMessages, sealMessage, sealNote } from '../../server/utils/message-crypto'
import { getTestDatabaseUrl } from './database'

/** Une copie vide des cinq tables, à part : changer la clé de tous les textes gênerait les autres tests, qui tournent en même temps. */
const url = getTestDatabaseUrl(process.env)
const main = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }, { schema: 'key_test' }) })
beforeAll(async () => {
  await main.$executeRaw`CREATE SCHEMA IF NOT EXISTS key_test`
  await main.$executeRaw`CREATE TABLE IF NOT EXISTS key_test.messages (LIKE public.messages INCLUDING ALL)`
  await main.$executeRaw`CREATE TABLE IF NOT EXISTS key_test.plans (LIKE public.plans INCLUDING ALL)`
  await main.$executeRaw`CREATE TABLE IF NOT EXISTS key_test.medical_visits (LIKE public.medical_visits INCLUDING ALL)`
  await main.$executeRaw`CREATE TABLE IF NOT EXISTS key_test.call_questions (LIKE public.call_questions INCLUDING ALL)`
  await main.$executeRaw`CREATE TABLE IF NOT EXISTS key_test.recordings (LIKE public.recordings)`
  // Prisma cherche ses listes de valeurs dans le même schéma
  await main.$executeRaw`CREATE TYPE key_test.plan_type AS ENUM ('BIRTH', 'POSTPARTUM')`
  await main.$executeRaw`CREATE TYPE key_test.visit_reminder AS ENUM ('EMAIL', 'WEB_PUSH')`
  await main.$executeRaw`CREATE TYPE key_test.recording_state AS ENUM ('RUNNING', 'CLOSING', 'READY', 'FAILED')`
  await main.$executeRaw`ALTER TABLE key_test.plans ALTER COLUMN type TYPE key_test.plan_type USING type::text::key_test.plan_type`
  await main.$executeRaw`ALTER TABLE key_test.recordings ALTER COLUMN state TYPE key_test.recording_state USING state::text::key_test.recording_state`
})
beforeEach(async () => {
  await db.message.deleteMany()
  await db.plan.deleteMany()
  await db.medicalVisit.deleteMany()
  await db.callQuestion.deleteMany()
  await db.recording.deleteMany()
})
afterAll(async () => {
  await main.$executeRaw`DROP TABLE key_test.messages, key_test.plans, key_test.medical_visits, key_test.call_questions, key_test.recordings`
  await main.$executeRaw`DROP TYPE key_test.recording_state, key_test.plan_type, key_test.visit_reminder`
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

it('plans et rendez-vous médicaux suivent la même clé, sans changer leur date', async () => {
  const userId = randomUUID(), [plan, visit] = [randomUUID(), randomUUID()], updatedAt = new Date('2027-01-05T10:00:00Z')
  await db.plan.create({ data: { id: plan, userId, type: 'BIRTH', updatedAt, ...sealNote({ a: 'plan' }, { table: 'plan', id: plan, userId }, makeKeys(first)) } })
  await db.medicalVisit.create({ data: { id: visit, userId, timezone: 'Europe/Paris', revision: randomUUID(), updatedAt, ...sealNote({ a: 'visite' }, { table: 'visit', id: visit, userId }, makeKeys(first)) } })
  // Une question préparée pour un appel, et la clé d'un enregistrement
  const [question, recording] = [randomUUID(), randomUUID()], sealedKey = sealNote({ a: 'clé' }, { table: 'recording', id: recording, userId }, makeKeys(first))
  await db.callQuestion.create({ data: { id: question, userId, appointmentId: randomUUID(), ...sealNote({ a: 'question' }, { table: 'question', id: question, userId }, makeKeys(first)) } })
  await db.recording.create({ data: { id: recording, roomId: randomUUID(), motherId: userId, doulaId: randomUUID(), consentedAt: updatedAt, startedAt: updatedAt, textVersion: 'v1', sealedKey: sealedKey.sealed, keyId: sealedKey.keyId, expiresAt: new Date('2027-02-05T10:00:00Z') } })
  await expect(checkMessageKeys(db, makeKeys(wrong))).rejects.toThrow(MessageKeyError)
  expect(await rekeyMessages(db, makeKeys(second, first), 1)).toBe(4)
  const q = await db.callQuestion.findUniqueOrThrow({ where: { id: question } }), k = await db.recording.findUniqueOrThrow({ where: { id: recording } })
  expect([openNote({ table: 'question', ...q }, makeKeys(second)), openNote({ table: 'recording', id: recording, userId, sealed: k.sealedKey!, keyId: k.keyId! }, makeKeys(second))]).toEqual([{ a: 'question' }, { a: 'clé' }])
  const p = await db.plan.findUniqueOrThrow({ where: { id: plan } }), v = await db.medicalVisit.findUniqueOrThrow({ where: { id: visit } })
  expect([openNote({ table: 'plan', ...p }, makeKeys(second)), openNote({ table: 'visit', ...v }, makeKeys(second))]).toEqual([{ a: 'plan' }, { a: 'visite' }])
  expect([p.updatedAt, v.updatedAt]).toEqual([updatedAt, updatedAt])
  // Un texte déplacé vers une autre ligne, une autre mère ou l'autre table ne s'ouvre pas
  for (const place of [{ table: 'plan' as const, id: visit, userId }, { table: 'plan' as const, id: plan, userId: randomUUID() }, { table: 'visit' as const, id: plan, userId }]) {
    expect(() => openNote({ ...place, sealed: p.sealed, keyId: p.keyId }, makeKeys(second))).toThrow(MessageKeyError)
  }
})
