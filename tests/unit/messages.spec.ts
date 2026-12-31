import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { makeKeys, MessageKeyError, openMessage, sealMessage } from '../../server/utils/message-crypto'
import { messageSchema } from '../../server/utils/message-input'
import { buildAgendaMail, buildWaitingMail } from '../../server/utils/agenda-mails'
import { getModuleOpening } from '../../server/utils/module-openings'
import { canChange, getBusinessHours, isJoinable } from '../../shared/utils/agenda'
import { cleanMessage, MESSAGE_MAX, splitLinks } from '../../shared/utils/messages'

const key = (fill: number) => Buffer.alloc(32, fill).toString('base64')
const place = { id: randomUUID(), motherId: randomUUID(), doulaId: randomUUID() }
const d = (value: string) => new Date(value)

describe('chiffrement d\'un message', () => {
  const keys = makeKeys(key(1))
  it('ne laisse rien lire, et ne donne jamais deux fois la même chose', () => {
    const text = 'Bébé dort mal, élan 🌙'
    const [a, b] = [sealMessage(text, place, keys), sealMessage(text, place, keys)]
    expect(a.sealed).not.toBe(b.sealed)
    expect(a.sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/)
    expect(Buffer.from(a.sealed.split('.')[3]!, 'base64url').toString('latin1')).not.toMatch(/dort/)
    expect(openMessage({ ...a, ...place }, keys)).toBe(text)
  })

  it('modifié, déplacé vers une autre mère, une autre doula ou une autre ligne : rien ne s\'ouvre', () => {
    const sealed = sealMessage('Secret', place, keys)
    const flip = (part: number) => sealed.sealed.split('.').map((value, i) => i === part ? (value[0] === 'A' ? 'B' : 'A') + value.slice(1) : value).join('.')
    for (const broken of [flip(1), flip(2), flip(3), 'v1.a.b', 'v2' + sealed.sealed.slice(2), '']) expect(() => openMessage({ ...sealed, sealed: broken, ...place }, keys), broken).toThrow(MessageKeyError)
    for (const field of ['id', 'motherId', 'doulaId'] as const) expect(() => openMessage({ ...sealed, ...place, [field]: randomUUID() }, keys), field).toThrow(MessageKeyError)
  })

  it('une étiquette raccourcie est refusée', () => {
    const { sealed, keyId } = sealMessage('Secret', place, keys), [version, iv, tag, data] = sealed.split('.')
    const short = Buffer.from(tag!, 'base64url').subarray(0, 4).toString('base64url')
    expect(() => openMessage({ sealed: [version, iv, short, data].join('.'), keyId, ...place }, keys)).toThrow(MessageKeyError)
  })

  it('mauvaise clé : une erreur claire, sans message ni clé. Ancienne clé gardée : tout se lit', () => {
    const sealed = sealMessage('Secret', place, keys)
    try {
      openMessage({ ...sealed, ...place }, makeKeys(key(2)))
      expect.unreachable()
    }
    catch (error) {
      expect(error).toBeInstanceOf(MessageKeyError)
      expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(new RegExp(`Secret|${key(1)}|${key(2)}`))
    }
    expect(openMessage({ ...sealed, ...place }, makeKeys(key(2), key(1)))).toBe('Secret')
  })
})

describe('texte d\'un message', () => {
  it('retire ce qui ne se voit pas, garde les emojis, les accents et les paragraphes', () => {
    expect(cleanMessage('  a\u202Eb\u200Bc\u0000d\uFEFF  \r\n\r\n\r\n\r\ne ')).toBe('abcd\n\ne')
    expect(cleanMessage('👩🏽‍🍼 ok')).toBe('👩🏽‍🍼 ok')
    expect(cleanMessage('exem\u200Dple.fr')).toBe('exemple.fr')
    expect(cleanMessage('e\u0301')).toBe('é')
    expect(cleanMessage('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>')
  })

  it('refuse un message vide, invisible ou trop long', () => {
    for (const text of ['', '   ', '\u200B\u202E', 'a'.repeat(MESSAGE_MAX + 1), 'a'.repeat(50_000), 5, null, ['a']]) expect(messageSchema.safeParse(text).success).toBe(false)
    expect(messageSchema.safeParse('a'.repeat(MESSAGE_MAX)).success).toBe(true)
  })

  it('un lien est montré en entier, sous sa vraie forme ; le reste est du texte', () => {
    expect(splitLinks('Regarde https://example.com/a?b=1. Bonne nuit')).toEqual([{ text: 'Regarde ' }, { link: 'https://example.com/a?b=1' }, { text: '. Bonne nuit' }])
    // Un « а » cyrillique
    expect(splitLinks('https://bаnque.fr')).toEqual([{ link: 'https://xn--bnque-4ve.fr/' }])
    for (const text of ['javascript:alert(1)', 'http://example.com', 'data:text/html,x', 'https://banque.fr@piege.fr/', 'https://']) expect(splitLinks(text), text).toEqual([{ text }])
  })
})

describe('temps', () => {
  const session = { startsAt: d('2027-03-01T10:00:00Z'), endsAt: d('2027-03-01T11:30:00Z') }
  it('« Rejoindre » : de dix minutes avant jusqu\'à la fin, à la milliseconde', () => {
    const at = (time: string) => isJoinable(session, d(time).getTime())
    expect([at('2027-03-01T09:49:59.999Z'), at('2027-03-01T09:50:00Z'), at('2027-03-01T11:29:59.999Z'), at('2027-03-01T11:30:00Z')]).toEqual([false, true, true, false])
    expect([canChange(session.startsAt, d('2027-02-28T10:00:00Z').getTime()), canChange(session.startsAt, d('2027-02-28T10:00:00.001Z').getTime())]).toEqual([true, false])
  })

  it('24 heures ouvrées : le week-end ne compte pas, et un changement d\'heure ne se voit pas', () => {
    const hours = (from: string, to: string, zone = 'Europe/Paris') => getBusinessHours(d(from).getTime(), d(to).getTime(), zone)
    expect(hours('2027-01-11T09:00:00Z', '2027-01-12T09:00:00Z')).toBe(24) // lundi, mardi
    expect(hours('2027-01-15T09:00:00Z', '2027-01-18T09:00:00Z')).toBe(24) // vendredi, lundi
    expect(hours('2027-01-16T09:00:00Z', '2027-01-17T20:00:00Z')).toBe(0) // samedi, dimanche
    expect(hours('2027-03-26T09:00:00Z', '2027-03-29T08:00:00Z')).toBe(24) // l'heure d'été commence le dimanche
    expect(hours('2027-11-05T14:00:00Z', '2027-11-08T15:00:00Z', 'America/Toronto')).toBe(24)
  })
})

describe('séance déplacée et module', () => {
  const zone = 'Europe/Paris', leads = [{ since: d('2026-01-01T00:00:00Z'), days: 3 }]
  const open = (session: string, now: string, dates: [string, string][]) => getModuleOpening(d(session), zone, leads, d(now), dates.map(([startsAt, until]) => ({ startsAt: d(startsAt), until: d(until) }))).toISOString()
  it('un module ouvert le reste quand sa séance est repoussée ; pas encore ouvert, il suit la nouvelle date', () => {
    expect(open('2027-03-20T10:00:00Z', '2027-02-09T10:00:00Z', [['2027-02-10T10:00:00Z', '2027-02-09T09:00:00Z']])).toBe('2027-02-06T23:00:00.000Z')
    expect(open('2027-03-20T10:00:00Z', '2027-02-02T10:00:00Z', [['2027-02-10T10:00:00Z', '2027-02-01T09:00:00Z']])).toBe('2027-03-16T23:00:00.000Z')
  })
  it('séance avancée : le module s\'ouvre au moment du changement, pas dans le passé', () => {
    expect(open('2027-02-03T10:00:00Z', '2027-02-02T10:00:00Z', [['2027-03-20T10:00:00Z', '2027-02-02T09:00:00Z']])).toBe('2027-02-02T09:00:00.000Z')
  })
})

describe('e-mails', () => {
  it('ne disent ni de quoi il s\'agit, ni avec qui, ni où', () => {
    const mails = (['BOOKED', 'MOVED', 'CANCELLED', 'DAY_BEFORE', 'HOUR_BEFORE'] as const).flatMap(kind => [true, false].flatMap(isDoula => (kind === 'BOOKED' ? [false] : [true, false]).map(isGroup =>
      buildAgendaMail({ kind, to: 'a@example.com', zone: 'America/Toronto', event: { id: 'x', moves: 0, startsAt: d('2027-03-14T14:00:00Z'), endsAt: d('2027-03-14T15:30:00Z') }, doula: 'Awa', isGroup, isDoula, siteUrl: 'https://site.example' }))))
    for (const { subject, text, html } of [...mails, ...[true, false].map(isDoula => buildWaitingMail('message', { to: 'a@example.com', isDoula, siteUrl: 'https://site.example' }))]) {
      expect(subject).not.toMatch(/doula|grossesse|bébé|groupe/i)
      expect(`${text} ${html}`).not.toMatch(/visio\.|undefined|null|\{\w+\}/)
    }
    // 14 h en temps universel, le jour où Toronto passe à l'heure d'été : 10 h là-bas
    expect(mails[0]!.text).toMatch(/10[ \u00A0\u202F]?h|10:00/)
  })
})
