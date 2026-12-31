import { randomUUID } from 'node:crypto'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'
import { emptyDraft } from '../../shared/utils/notebook'
import { createCallDoula, db, giveProgram, redis } from '../db/factories'
import { Client, loginMother } from './client'
import { startServer } from './server'
import { expect, test } from './test'

/** Un mot qu'aucun autre test n'écrit : s'il apparaît quelque part, il vient d'ici. */
const WORD = `SANTE${randomUUID().slice(0, 8)}`
const DAY = 86_400_000, toDay = (time: number) => new Date(time).toISOString().slice(0, 10)

/** Les tables où ce texte est lisible, colonne par colonne : aucune table ne peut être oubliée. */
async function findInBase(text: string) {
  const rows = await db.$queryRaw<{ name: string }[]>`
    select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'
    and query_to_xml(format('select 1 as x from %I t where t::text like %L limit 1', table_name, '%' || ${text} || '%'), false, true, '')::text like '%<x>%'`
  return rows.map(({ name }) => name).sort()
}

async function findInRedis(text: string) {
  const found: string[] = []
  for (const key of await redis.keys('*')) {
    const dump = await redis.dumpBuffer(key)
    if (key.includes(text) || dump?.includes(text)) found.push(key)
  }
  return found
}

/** Sujet et texte de tous les e-mails reçus par la boîte de test. */
async function findInMails(text: string) {
  const { messages_count: count } = await (await fetch(`http://127.0.0.1:8025/api/v1/search?query=${encodeURIComponent(text)}`)).json() as { messages_count: number }
  return count
}

test('une donnée de santé, de la saisie à la suppression du compte', async () => {
  const server = await startServer(3153), doula = await createCallDoula()
  try {
    const { client, user } = await loginMother(new Client(server.url))
    await giveProgram(user.id, { doulaId: doula.id })
    const send = async (method: string, path: string, body: unknown) => {
      const { status, data } = await client.send(method, path, body)
      expect(status, path).toBe(200)
      return data as Record<string, string>
    }
    const due = toDay(Date.now() + 60 * DAY)
    await send('PUT', '/api/account/journey', { dueDate: due, birthDate: null, consent: CONSENT_VERSIONS.HEALTH_DATA, weekly: true })
    await send('POST', '/api/mother/notebook/consent', { version: CONSENT_VERSIONS.NOTEBOOK })
    await send('PUT', '/api/mother/notebook/answer', { type: 'BIRTH', promptId: 'presence', number: 1, rev: null, draft: { ...emptyDraft(), text: WORD } })
    await send('POST', '/api/mother/notebook/visits', { kind: WORD, place: WORD, when: { day: toDay(Date.now() + 3 * DAY), minute: 600 } })
    await send('POST', '/api/mother/messages', { doulaId: doula.id, sendId: randomUUID(), text: `Un message, ${WORD}` })

    // Écrite chez nous, elle n'est lisible nulle part : ni base, ni Redis, ni file, ni journal, ni e-mail
    expect(await findInBase(WORD)).toEqual([])
    expect(await findInRedis(WORD)).toEqual([])
    expect(await findInRedis(due)).toEqual([])
    expect(server.output()).not.toContain(WORD)
    expect(server.output()).not.toContain(due)
    expect(await findInMails(WORD)).toBe(0)

    // L'export la rend entière à sa propriétaire
    const file = JSON.stringify(await send('POST', '/api/account/export', {}))
    expect(file.split(WORD).length - 1).toBeGreaterThanOrEqual(4)
    expect(file).toContain(due)

    // Où le compte est nommé avant, puis après sa suppression
    expect(await findInBase(user.id)).toEqual(expect.arrayContaining(['consents', 'journeys', 'medical_visits', 'messages', 'plans', 'users']))
    await send('POST', '/api/account/delete', { confirmation: 'supprimer' })
    // Seule trace voulue : un numéro et une date, pour refaire la suppression si une ancienne sauvegarde est restaurée
    expect(await findInBase(user.id)).toEqual(['account_erasures'])
    expect(await db.accountErasure.findUnique({ where: { userId: user.id } })).toEqual({ userId: user.id, erasedAt: expect.any(Date) })
    expect(await findInBase(user.email)).toEqual([])
    expect((await findInRedis(user.id)).filter(key => !key.startsWith('limit:'))).toEqual([])
    expect(await findInRedis(user.email)).toEqual([])
    expect(server.output()).not.toContain(user.email)
  }
  finally {
    server.stop()
  }
})
