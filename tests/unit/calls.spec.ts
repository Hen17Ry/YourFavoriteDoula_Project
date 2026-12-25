import { describe, expect, it } from 'vitest'
import { buildCallMail } from '../../server/utils/call-mails'
import type { CallMail } from '../../server/utils/call-mails'
import { getApprovedRetention, getRetentionDays } from '../../server/utils/call-retention'
import { describeUncaught } from '../../server/utils/uncaught'
import { buildCalendar, exceptionSchema, firstNameSchema, meetingUrlSchema, phoneSchema, weeklyHoursSchema, zoneSchema } from '../../shared/utils/calls'

const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success

describe('saisies', () => {
  it('prénom : des lettres, jamais une adresse ni une balise', () => {
    for (const name of ['Nina', 'Anne-Marie', 'Zoé', 'N’Dèye', 'Marie Lou']) expect(ok(firstNameSchema, name), name).toBe(true)
    for (const name of ['', ' ', 'www.piege.fr', 'https://piege', '<b>', 'Nina\nBcc', 'a'.repeat(51), 'Gagnez 1000']) expect(ok(firstNameSchema, name), name).toBe(false)
  })

  it('numéro : ramené à ses chiffres', () => {
    expect(phoneSchema.parse('+33 6 12.34-56 78')).toBe('+33612345678')
    for (const phone of ['', '12', 'abc', '+33 6 12 34 56 78 ou', '++33612345678', '1'.repeat(16)]) expect(ok(phoneSchema, phone), phone).toBe(false)
  })

  it('lien visio : https seulement, sans identifiant ni adresse interne', () => {
    for (const url of ['https://meet.example.com/abc-def', 'https://zoom.example.com/j/123?pwd=abc']) expect(ok(meetingUrlSchema, url), url).toBe(true)
    for (const url of ['http://meet.example.com/a', 'javascript:alert(1)', 'https://localhost/a', 'https://127.0.0.1/a', 'https://a:b@meet.example.com', 'https://meet.example.com:8080/', 'https://meet.example.com/"onclick', 'https://', 'meet.example.com']) expect(ok(meetingUrlSchema, url), url).toBe(false)
  })

  it('fuseau, horaires et dates à part', () => {
    expect(ok(zoneSchema, 'America/Toronto')).toBe(true)
    expect(ok(zoneSchema, '+02:00')).toBe(false)
    const day = { weekday: 1, startMinute: 540, endMinute: 720 }
    expect(ok(weeklyHoursSchema, [day, { ...day, startMinute: 720, endMinute: 780 }])).toBe(true)
    for (const list of [[day, { ...day, startMinute: 700, endMinute: 780 }], [{ ...day, endMinute: 550 }], [{ ...day, weekday: 8 }], [{ ...day, endMinute: 1441 }]]) expect(ok(weeklyHoursSchema, list)).toBe(false)
    const dates = { kind: 'BLOCKED', firstDay: '2027-02-01', lastDay: '2027-02-03', startMinute: 0, endMinute: 1440 }
    expect(ok(exceptionSchema, dates)).toBe(true)
    for (const wrong of [{ lastDay: '2027-01-31' }, { lastDay: '2029-01-01' }, { firstDay: '2027-02-30' }, { kind: 'AUTRE' }, { extra: 1 }]) expect(ok(exceptionSchema, { ...dates, ...wrong })).toBe(false)
  })
})

describe('fichier calendrier', () => {
  const event = { uid: 'abc', startsAt: new Date('2027-03-15T14:00:00Z'), endsAt: new Date('2027-03-15T14:20:00Z'), title: 'Appel', description: 'Appel, en visio ; à\nl’heure', url: `https://visio.example.com/${'é'.repeat(60)}`, sequence: 2 }
  it('échappe le texte, coupe les lignes et garde l\'heure universelle', () => {
    const file = buildCalendar(event, new Date('2027-03-01T00:00:00Z'))
    expect(file).toContain('DTSTART:20270315T140000Z\r\nDTEND:20270315T142000Z')
    expect(file).toContain('SEQUENCE:2')
    expect(file).toContain('DESCRIPTION:Appel\\, en visio \\; à\\nl’heure')
    for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
  })
})

describe('e-mails', () => {
  const call = { id: 'x', firstName: 'Nina', email: 'nina@example.com', channel: 'VIDEO', phone: null, timezone: 'America/Toronto', doulaId: 'd', userId: null, startsAt: new Date('2027-03-15T14:00:00Z'), endsAt: new Date('2027-03-15T14:20:00Z'), status: 'BOOKED', moves: 0, createdAt: new Date(), updatedAt: new Date(), doula: { email: 'doula@example.com', firstName: 'Awa', timezone: 'Europe/Paris', calendar: { meetingUrl: 'https://visio.example.com/appel' } } } satisfies CallMail['call']
  const base = { note: null, forStart: call.startsAt, reader: call.doula, siteUrl: 'https://site.example', token: 'jeton' }
  const kinds = ['BOOKED', 'MOVED', 'CANCELLED', 'EXISTING', 'DAY_BEFORE', 'HOUR_BEFORE', 'REASSIGNED', 'HANDED_OVER'] as const

  it('chacune lit l\'heure de son fuseau', () => {
    const guest = buildCallMail({ ...base, call, kind: 'BOOKED', party: 'GUEST' })
    expect(guest.subject).toBe('Ton appel : lundi 15 mars à 10 h')
    expect(guest.text).toContain('Toronto')
    const doula = buildCallMail({ ...base, call, kind: 'BOOKED', party: 'DOULA' })
    expect(doula.subject).toBe('Nouvel appel : lundi 15 mars à 15 h')
    expect(doula.text).toContain('Chez elle, ce sera lundi 15 mars à 10 h')
    expect(doula.text).not.toMatch(/nina@example.com|jeton/)
  })

  it('l\'objet et le calendrier ne parlent ni de grossesse, ni de bébé, ni de doula', () => {
    for (const kind of kinds) {
      for (const party of ['GUEST', 'DOULA'] as const) {
        // Chaque message n'a qu'un seul lecteur possible
        if (kind === (party === 'DOULA' ? 'EXISTING' : 'HANDED_OVER') || (party === 'DOULA' && kind === 'REASSIGNED')) continue
        const { subject, calendar = '' } = buildCallMail({ ...base, call, kind, party })
        expect(subject + calendar, kind).not.toMatch(/doula|grossesse|enceinte|bébé|bebe|naissance|accouch|mère|maman/i)
        expect(subject, kind).not.toMatch(/undefined|\{|Nina/)
      }
    }
  })

  it('l\'annulation porte le mot de la doula, échappé, et aucun lien personnel', () => {
    const mail = buildCallMail({ ...base, call, kind: 'CANCELLED', party: 'GUEST', note: 'Je suis "malade" & désolée' })
    expect(mail.html).toContain('&#34;malade&#34; &#38;')
    expect(mail.text).not.toContain('jeton')
    expect(mail.calendar).toBeUndefined()
  })
})

describe('durée de conservation', () => {
  it('refuse toute valeur absente, nulle ou invalide', () => {
    for (const value of [undefined, null, 0, -5, 29, 3651, 30.5, Number.NaN, Infinity, '365', '']) expect(getRetentionDays(value), String(value)).toBeNull()
    expect(getRetentionDays(365)).toBe(365)
  })
  it('reste désactivée tant qu\'un juriste n\'a pas signé', () => {
    const entry = { label: '', reviewer: 'juriste', value: 365, note: '', reviewedBy: null, reviewedOn: null }
    expect(getApprovedRetention(entry)).toBeNull()
    expect(getApprovedRetention({ ...entry, reviewedBy: 'Me Durand' })).toBeNull()
    expect(getApprovedRetention({ ...entry, reviewedBy: 'Me Durand', reviewedOn: '2026-12-01' })).toBe(365)
    expect(getApprovedRetention({ ...entry, value: 0, reviewedBy: 'Me Durand', reviewedOn: '2026-12-01' })).toBeNull()
  })
})

it('une erreur échappée ne montre jamais son message', () => {
  const line = describeUncaught('worker', Object.assign(new Error('nina@example.com'), { code: 'P2002' }))
  expect(line).toContain('P2002')
  expect(line).not.toContain('nina')
  expect(describeUncaught('worker', 'nina@example.com')).not.toContain('nina')
})
