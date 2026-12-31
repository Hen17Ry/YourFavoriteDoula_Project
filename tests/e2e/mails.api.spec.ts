import { createHmac, randomUUID } from 'node:crypto'
import { createUser, db } from '../db/factories'
import { BASE, Client, loginDoula } from './client'
import { TEST_MAIL_SECRET } from './server'
import { expect, test } from './test'

test('un refus signé se voit dans l\'administration ; sans bonne signature, rien n\'est lu', async () => {
  const user = await createUser(), body = JSON.stringify({ type: 'email.bounced', created_at: new Date().toISOString(), data: { to: [user.email], bounce: { type: 'Permanent' } } })
  const send = (secret: string) => {
    const id = `msg_${randomUUID()}`, timestamp = String(Math.floor(Date.now() / 1000))
    const signature = `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${timestamp}.${body}`).digest('base64')}`
    return fetch(`${BASE.replace('https://localhost:3443', 'http://127.0.0.1:3100')}/api/mails/event`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': signature, 'x-forwarded-for': '127.8.8.8' } })
  }
  expect((await send(`whsec_${Buffer.alloc(24, 6).toString('base64')}`)).status).toBe(400)
  expect(await db.mailRefusal.count({ where: { userId: user.id } })).toBe(0)
  expect((await send(TEST_MAIL_SECRET)).status).toBe(200)

  const { client } = await loginDoula('ADMIN')
  const { sending } = (await client.send('GET', '/api/admin/mails')).data as { sending: { usage: null, refusals: { people: unknown[] } } }
  expect(sending.refusals.people).toContainEqual(expect.objectContaining({ id: user.id, kind: 'BOUNCED' }))
  expect(JSON.stringify(sending)).not.toContain(user.email)
  expect(sending.usage).toBeNull()

  expect((await client.send('PUT', '/api/admin/settings', { replyEmail: 'pas une adresse' })).status).toBe(400)
  expect((await new Client().send('GET', '/api/admin/mails')).status).toBe(401)
})
