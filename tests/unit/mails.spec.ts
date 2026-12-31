import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { isRefused, isSurelyNotSent } from '../../server/utils/call-notices'
import { toOutgoing } from '../../server/utils/mail'
import { createResend, verifyMailEvent } from '../../server/utils/mail-provider'
import type { OutgoingMail } from '../../server/utils/mail-provider'
import { addFooter, buildLoginMail, buildMail } from '../../server/utils/mail-templates'

const SECRET = `whsec_${Buffer.from('un secret de test bien assez long').toString('base64')}`
const mail: OutgoingMail = { from: 'a@example.com', to: 'b@example.com', subject: 's', text: 't', html: '<p>h</p>', attachments: [], key: 'call-1', isRepeatable: true }

describe('service d\'envoi', () => {
  let close = () => {}
  afterEach(() => close())
  /** Un faux service, sur cette machine : il répond dans l'ordre donné, puis accepte. */
  async function service(...answers: [number, string][]) {
    const seen: { key: string, auth: string, body: Record<string, unknown> }[] = []
    const server = createServer(async (request, response) => {
      let body = ''
      for await (const part of request) body += part
      seen.push({ key: String(request.headers['idempotency-key']), auth: String(request.headers.authorization), body: JSON.parse(body) })
      const [status, name] = answers.shift() ?? [200, 'ok']
      if (!status) return request.socket.destroy()
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(status === 200 ? { id: '1' } : { name, message: 'b@example.com' }))
    }).listen(0, '127.0.0.1')
    await new Promise(resolve => server.once('listening', resolve))
    close = () => server.close()
    return { seen, send: createResend({ key: 'fausse', url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, waitMs: 1 }) }
  }

  it('une panne se réessaie avec la même clé : l\'e-mail ne part pas deux fois', async () => {
    const { seen, send } = await service([500, 'internal_server_error'], [0, ''])
    await send({ ...mail, replyTo: 'r@example.com', attachments: [{ filename: 'logo.png', content: Buffer.from('x'), contentType: 'image/png', cid: 'logo' }] })
    expect(seen.map(({ key }) => key)).toEqual(['call-1', 'call-1', 'call-1'])
    expect(seen[2]).toMatchObject({ auth: 'Bearer fausse', body: { to: ['b@example.com'], reply_to: 'r@example.com', attachments: [{ filename: 'logo.png', content: 'eA==', content_type: 'image/png', content_id: 'logo' }] } })
  })

  it('refus définitif, limite atteinte et doute : chacun a sa suite, et l\'erreur ne dit jamais à qui', async () => {
    const run = async (answers: [number, string][], more = {}) => {
      const { send, seen } = await service(...answers)
      const error = await send({ ...mail, ...more }).then(() => null, (caught: Error) => caught)
      close()
      expect(JSON.stringify(error) + error?.message).not.toContain('example.com')
      return { tries: seen.length, isRefused: isRefused(error), again: isSurelyNotSent(error) && !isRefused(error) }
    }
    const down = Array(3).fill([503, 'service_unavailable'])
    expect(await run([[422, 'validation_error']])).toEqual({ tries: 1, isRefused: true, again: false })
    expect(await run([[429, 'daily_quota_exceeded']])).toEqual({ tries: 1, isRefused: false, again: true })
    expect(await run([[403, 'validation_error']])).toEqual({ tries: 1, isRefused: false, again: true })
    expect(await run([...down])).toEqual({ tries: 3, isRefused: false, again: true })
    // Sans numéro stable, un message peut-être parti ne repart pas
    expect(await run([...down], { isRepeatable: false })).toEqual({ tries: 3, isRefused: false, again: false })
    const { send } = await service([409, 'invalid_idempotent_request'])
    await expect(send(mail)).resolves.toBeUndefined()
  })
})

describe('événements signés', () => {
  const now = Date.parse('2027-01-05T10:00:00Z')
  const body = (type: string, data = {}) => JSON.stringify({ type, created_at: '2027-01-05T09:59:00.000Z', data: { to: ['Nina <Nina@Example.com>'], subject: 'x', ...data } })
  const sign = (text: string, { id = 'msg_1', at = now, secret = SECRET } = {}) => {
    const timestamp = String(Math.floor(at / 1000))
    return { id, timestamp, signature: `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${timestamp}.${text}`).digest('base64')}` }
  }

  it('lit un refus, une plainte et une remise', () => {
    const read = (text: string) => verifyMailEvent(text, sign(text), SECRET, now)
    expect(read(body('email.bounced', { bounce: { type: 'Permanent', message: 'x' } }))).toEqual({ id: 'msg_1', kind: 'BOUNCED', isPermanent: true, to: 'nina@example.com', at: new Date('2027-01-05T09:59:00Z') })
    expect(read(body('email.bounced', { bounce: { type: 'Transient' } }))).toMatchObject({ isPermanent: false })
    expect(read(body('email.complained'))).toMatchObject({ kind: 'COMPLAINED', isPermanent: true })
    expect(read(body('email.delivered'))).toMatchObject({ kind: 'DELIVERED' })
    expect(read(body('email.sent'))).toBe('other')
  })

  it('refuse une fausse signature, un texte changé, une heure passée et des en-têtes absents', () => {
    const text = body('email.bounced'), good = sign(text)
    expect(verifyMailEvent(text.replace('Nina@', 'Lea@'), good, SECRET, now)).toBeNull()
    expect(verifyMailEvent(text, sign(text, { secret: `whsec_${Buffer.from('un autre').toString('base64')}` }), SECRET, now)).toBeNull()
    expect(verifyMailEvent(text, sign(text, { at: now - 6 * 60_000 }), SECRET, now)).toBeNull()
    expect(verifyMailEvent(text, { ...good, id: 'msg_2' }, SECRET, now)).toBeNull()
    for (const name of ['id', 'timestamp', 'signature'] as const) expect(verifyMailEvent(text, { ...good, [name]: undefined }, SECRET, now), name).toBeNull()
    expect(verifyMailEvent(text, { ...good, signature: `v1,abcd ${good.signature}` }, SECRET, now), 'clé en cours de changement').toMatchObject({ kind: 'BOUNCED' })
  })
})

describe('contenu des e-mails', () => {
  it('aucune phrase ne parle de grossesse, de santé, de bébé ni de carnet : le service d\'envoi garde une copie', () => {
    const words = /grossesse|enceinte|b[ée]b[ée]|naissance|accouch|allait|sant[ée]|m[ée]dic|carnet|trimestre|semaines? de|maman|sage-femme|deuil|fausse couche|terme\b/i
    const read = (value: unknown, path: string): void => {
      if (typeof value === 'string') return expect(value, path).not.toMatch(words)
      for (const [key, next] of Object.entries(value as object)) read(next, `${path}.${key}`)
    }
    read(mails, 'mails')
  })

  it('aucun modèle ne reçoit un message, une note, un carnet ni le texte de la semaine', () => {
    const code = ['call-mails', 'agenda-mails', 'weekly-mails', 'sale-mails', 'mail-templates', 'visit-reminders'].map(name => readFileSync(`server/utils/${name}.ts`, 'utf8')).join('\n')
    expect(code).not.toMatch(/openMessage|openNote|content\.(?:title|body)|notSuitable|dueDate|birthDate|call\.phone/)
  })

  it('logo joint, texte complet, mode sombre, et rien à charger ailleurs', () => {
    const { outgoing } = toOutgoing(buildLoginMail({ to: 'nina@example.com', firstName: 'Nina', link: 'https://site.example/connexion/lien#jeton', code: '123456' }), { from: 'Site <a@example.com>', replyTo: 'bonjour@example.com' })
    expect(outgoing.attachments.map(({ cid }) => cid)).toEqual(['logo'])
    expect(outgoing).toMatchObject({ replyTo: 'bonjour@example.com', isRepeatable: false })
    expect(outgoing.html).toContain('src="cid:logo"')
    expect(outgoing.html).toContain('prefers-color-scheme:dark')
    expect(outgoing.html).not.toMatch(/(?:src|background)="?https?:|url\(/)
    // Gmail coupe un e-mail de plus de 102 Ko
    expect(outgoing.html.length).toBeLessThan(30_000)
    for (const part of ['123 456', 'https://site.example/connexion/lien#jeton', 'Bonjour Nina,']) expect(outgoing.text).toContain(part)
  })

  it('un texte reste un texte, et le bas de page tient dans la carte', () => {
    const { html } = addFooter(buildMail('a@example.com', '<b>', ['<script>', { note: '"&' }]), { text: '<i>', link: 'https://site.example/?a=1&b="', label: 'x' })
    expect(html).not.toMatch(/<script>|<b>|<i>/)
    expect(html.endsWith('</td></tr></table></td></tr></table></body></html>')).toBe(true)
  })
})
