import 'dotenv/config'
import { createEvent } from 'h3'
import type { H3Event } from 'h3'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth } from '../../server/utils/auth'
import { orUnavailable, requireOwned, requireRecentLogin, requireRole, requireSetup, requireStage, requireUser } from '../../server/utils/auth'
import { buildLoginMail } from '../../server/utils/mail-templates'

beforeEach(() => vi.spyOn(console, 'info').mockImplementation(() => {}))
afterEach(() => vi.restoreAllMocks())

const mother: Auth = { userId: 'mere', firstName: 'Claire', email: 'claire@example.com', role: 'MOTHER', stage: 'full', loginAt: Date.now(), expiresAt: Date.now() + 60_000, hasFactor: false, isPaused: false, token: 'x' }

function eventFor(auth: Partial<Auth> | null): H3Event {
  const req = new IncomingMessage(new Socket())
  req.url = '/api/test'
  const event = createEvent(req, new ServerResponse(req))
  event.context.auth = Promise.resolve(auth && { ...mother, ...auth })
  return event
}
const refusal = (work: Promise<unknown>) => work.then(() => 200, (error: { statusCode: number, data?: { code: string } }) => [error.statusCode, error.data?.code])

describe('gardes d\'accès', () => {
  it('requireUser refuse sans session, ou avant la double authentification', async () => {
    expect(await requireUser(eventFor({}))).toMatchObject({ userId: 'mere' })
    for (const auth of [null, { stage: 'setup' }, { stage: 'verify' }] as const) {
      expect(await refusal(requireUser(eventFor(auth)))).toEqual([401, 'login'])
    }
  })

  it('requireRole vérifie le rôle, après la session', async () => {
    expect(await refusal(requireRole(eventFor({}), 'DOULA'))).toEqual([403, 'role'])
    expect(await refusal(requireRole(eventFor({ role: 'DOULA', stage: 'verify' }), 'DOULA'))).toEqual([401, 'login'])
    expect(await requireRole(eventFor({ role: 'ADMIN' }), 'DOULA', 'ADMIN')).toBeTruthy()
  })

  it('requireRecentLogin demande une connexion de moins de 10 minutes', async () => {
    expect(await requireRecentLogin(eventFor({ loginAt: Date.now() - 9 * 60_000 }))).toBeTruthy()
    expect(await refusal(requireRecentLogin(eventFor({ loginAt: Date.now() - 11 * 60_000 })))).toEqual([403, 'recent-login'])
  })

  it('requireStage n\'accepte que l\'étape prévue', async () => {
    expect(await requireStage(eventFor({ stage: 'setup' }), 'setup')).toBeTruthy()
    for (const stage of ['verify', 'full'] as const) expect(await refusal(requireStage(eventFor({ stage }), 'setup'))).toEqual([401, 'login'])
  })

  it('requireRecentLogin vérifie aussi le rôle', async () => {
    expect(await refusal(requireRecentLogin(eventFor({ role: 'DOULA' }), 'MOTHER'))).toEqual([403, 'role'])
  })

  it('requireSetup : la doula à son étape, ou une mère vérifiée depuis peu et sans application', async () => {
    expect(await requireSetup(eventFor({ role: 'DOULA', stage: 'setup' }))).toBeTruthy()
    expect(await requireSetup(eventFor({}))).toBeTruthy()
    expect(await refusal(requireSetup(eventFor({ loginAt: Date.now() - 11 * 60_000 })))).toEqual([403, 'recent-login'])
    for (const auth of [null, { hasFactor: true }, { role: 'DOULA', hasFactor: true }, { stage: 'verify' }] as const) {
      expect(await refusal(requireSetup(eventFor(auth)))).toEqual([401, 'login'])
    }
  })

  it('requireOwned répond pareil pour la donnée d\'une autre et une donnée absente', async () => {
    const plans = [{ id: 'a', userId: 'mere' }, { id: 'b', userId: 'autre' }]
    const find = (id: string) => async (userId: string) => plans.find(plan => plan.id === id && plan.userId === userId) ?? null
    expect(await requireOwned(eventFor({}), find('a'))).toEqual(plans[0])
    const answer = async (id: string) => JSON.stringify(await requireOwned(eventFor({}), find(id)).catch((error: Error) => ({ ...error, message: error.message })))
    expect(await answer('b')).toBe(await answer('absent'))
    expect(await refusal(requireOwned(eventFor(null), find('a')))).toEqual([401, 'login'])
  })

  it('une panne donne 503, jamais un accès', async () => {
    const down = () => Promise.reject(new Error('connexion perdue'))
    expect(await refusal(orUnavailable(down))).toEqual([503, undefined])
    expect(await refusal(requireOwned(eventFor({}), down))).toEqual([503, undefined])
  })

  it('le refus est journalisé sans donnée personnelle', async () => {
    await refusal(requireRole(eventFor({}), 'DOULA'))
    const line = vi.mocked(console.info).mock.calls[0]![0] as string
    expect(JSON.parse(line)).toMatchObject({ level: 'security', event: 'access_denied', userId: 'mere', reason: 'role' })
    expect(line).not.toMatch(/claire|example/i)
  })
})

describe('e-mail de connexion', () => {
  const mail = buildLoginMail({ to: 'a@example.com', firstName: '<img src=x onerror=1>', link: 'https://exemple.fr/connexion/lien#jeton', code: '012345' })

  it('contient le lien, le code et le rappel, dans les deux versions', () => {
    for (const version of [mail.text, mail.html]) {
      expect(version).toContain('https://exemple.fr/connexion/lien#jeton')
      expect(version).toContain('012 345')
      expect(version).toContain('Ne donnez jamais ce code')
      expect(version).not.toContain('undefined')
    }
    // Le sujet s'affiche sur un téléphone verrouillé.
    expect(mail.subject).not.toMatch(/\d/)
  })

  it('n\'exécute pas un prénom piégé et ne charge aucune image d\'ailleurs', () => {
    expect([...mail.html.matchAll(/<img[^>]*src=(\S+)/g)].map(([, source]) => source)).toEqual(['"cid:logo"'])
  })
})
