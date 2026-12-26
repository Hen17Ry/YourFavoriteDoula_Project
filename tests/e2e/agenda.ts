import { randomUUID } from 'node:crypto'
import { getFreeSlots } from '../../server/utils/slots'
import { createCallDoula, db, redis } from '../db/factories'
import { test as base } from './test'

const MAILPIT = `http://127.0.0.1:${process.env.MAILPIT_PORT ?? 8025}/api/v1`
const LOCK = 'e2e:agenda'

/** Attend un e-mail dont l'objet commence ainsi, et le lit. */
export async function waitMail(to: string, subject: string): Promise<{ subject: string, text: string, token: string, files: string[] }> {
  for (let i = 0; i < 150; i++) {
    const { messages } = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages: { ID: string, Subject: string }[] }
    const found = messages.find(message => message.Subject.startsWith(subject))
    if (found) {
      const mail = await (await fetch(`${MAILPIT}/message/${found.ID}`)).json() as { Text: string, Attachments: { FileName: string, PartID: string }[] }
      const files = await Promise.all(mail.Attachments.map(async file => (await fetch(`${MAILPIT}/message/${found.ID}/part/${file.PartID}`)).text()))
      return { subject: found.Subject, text: mail.Text, token: mail.Text.match(/mon-appel#([\w-]{43})/)?.[1] ?? '', files }
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`Aucun e-mail « ${subject} »`)
}
export const countMails = async (to: string) => ((await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: unknown[] }).messages.length

/**
 * /reserver réunit toutes les doulas du site : un seul test à la fois en ouvre. Au départ, `doula` est la seule. Un test qui
 * en veut plusieurs crée les autres lui-même.
 */
export const test = base.extend<{ agenda: undefined, doula: Awaited<ReturnType<typeof createCallDoula>> & { slots: () => Promise<string[]> } }>({
  /** Le verrou seul, pour un test qui rend une doula réservable sans passer par `doula`. */
  // eslint-disable-next-line no-empty-pattern
  agenda: [async ({}, use) => {
    const me = randomUUID()
    while (!await redis.set(LOCK, me, 'PX', 90_000, 'NX')) await new Promise(resolve => setTimeout(resolve, 200))
    // Un long parcours garde le verrou ; un test arrêté net le perd après 90 secondes
    const keep = setInterval(() => redis.pexpire(LOCK, 90_000), 30_000)
    await use(undefined)
    clearInterval(keep)
    if (await redis.get(LOCK) === me) await redis.del(LOCK)
  }, { timeout: 180_000 }],
  doula: async ({ agenda: _ }, use) => {
    await db.doulaCalendar.updateMany({ data: { meetingUrl: null } })
    const doula = await createCallDoula()
    await use({ ...doula, slots: async () => (await getFreeSlots(db, doula.id, new Date())).map(slot => new Date(slot).toISOString()) })
    await db.doulaCalendar.updateMany({ data: { meetingUrl: null } })
  },
})
