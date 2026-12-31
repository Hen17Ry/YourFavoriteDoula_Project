import { describe, expect, it } from 'vitest'
import { buildCallMail } from '../../server/utils/call-mails'
import type { CallMail } from '../../server/utils/call-mails'
import { getRetentionDays } from '../../server/utils/call-retention'
import { describeUncaught } from '../../server/utils/uncaught'
import { buildCalendar, getCalendarLinks } from '../../shared/utils/calendar'
import { exceptionSchema, firstNameSchema, meetingUrlSchema, phoneSchema, weeklyHoursSchema, zoneSchema } from '../../shared/utils/calls'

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
  const event = { id: 'abc', startsAt: new Date('2027-03-15T14:00:00Z'), endsAt: new Date('2027-03-15T14:20:00Z'), title: 'Appel', description: 'Appel, en visio ; à\nl’heure', url: `https://visio.example.com/${'é'.repeat(60)}`, moves: 2 }
  it('échappe le texte, coupe les lignes et garde l\'heure universelle', () => {
    const file = buildCalendar(event, undefined, new Date('2027-03-01T00:00:00Z'))
    expect(file).toContain('DTSTART:20270315T140000Z\r\nDTEND:20270315T142000Z')
    expect(file).toContain('SEQUENCE:2')
    expect(file).toContain('DESCRIPTION:Appel\\, en visio \\; à\\nl’heure')
    for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
  })
  it('déplacé puis annulé : le même événement, avec un numéro qui monte ; l\'annulation ne mène plus à la salle', () => {
    const people = { organizer: 'bonjour@site.example', attendee: 'nina@example.com' }
    const [first, moved, gone] = [buildCalendar({ ...event, moves: 0 }, { method: 'REQUEST', ...people }), buildCalendar({ ...event, moves: 1 }, { method: 'REQUEST', ...people }), buildCalendar({ ...event, moves: 2 }, { method: 'CANCEL', ...people })]
    for (const [file, moves] of [[first, 0], [moved, 1], [gone, 2]] as const) {
      expect(file).toContain(`UID:abc@appel\r\nSEQUENCE:${moves}\r\n`)
      expect(file.replaceAll('\r\n ', '')).toContain('mailto:nina@example.com')
    }
    expect(gone).toContain('METHOD:CANCEL')
    expect(gone).toContain('STATUS:CANCELLED')
    expect(gone).not.toContain('visio.example.com')
  })
  it('Google et Outlook : la même heure, universelle', () => {
    const { google, outlook } = getCalendarLinks(event)
    expect(new URL(google).searchParams.get('dates')).toBe('20270315T140000Z/20270315T142000Z')
    expect(new URL(outlook).searchParams.get('startdt')).toBe('2027-03-15T14:00:00.000Z')
    expect([new URL(google).hostname, new URL(outlook).hostname]).toEqual(['calendar.google.com', 'outlook.live.com'])
  })
})

describe('e-mails', () => {
  const call = { id: 'x', firstName: 'Nina', email: 'nina@example.com', channel: 'VIDEO', phone: null, timezone: 'America/Toronto', doulaId: 'd', userId: null, startsAt: new Date('2027-03-15T14:00:00Z'), endsAt: new Date('2027-03-15T14:20:00Z'), status: 'BOOKED', moves: 0, notSuitableAt: null, notSuitableNote: null, createdAt: new Date(), updatedAt: new Date(), doula: { email: 'doula@example.com', firstName: 'Awa', timezone: 'Europe/Paris' } } satisfies CallMail['call']
  const base = { note: null, lead: null, forStart: call.startsAt, reader: call.doula, siteUrl: 'https://site.example' }
  const kinds = ['BOOKED', 'MOVED', 'CANCELLED', 'DAY_BEFORE', 'HOUR_BEFORE', 'REASSIGNED', 'HANDED_OVER'] as const

  it('chacune lit l\'heure de son fuseau', () => {
    const guest = buildCallMail({ ...base, call, kind: 'BOOKED', party: 'GUEST' })
    expect(guest.subject).toBe('Votre appel : lundi 15 mars à 10 h')
    expect(guest.text).toContain('Toronto')
    const doula = buildCallMail({ ...base, call, kind: 'BOOKED', party: 'DOULA' })
    expect(doula.subject).toBe('Nouvel appel : lundi 15 mars à 15 h')
    expect(doula.text).toContain('Chez elle, ce sera lundi 15 mars à 10 h')
    expect(doula.text).not.toMatch(/nina@example.com/)
  })

  it('l\'objet et le calendrier ne parlent ni de grossesse, ni de bébé, ni de doula', () => {
    for (const kind of kinds) {
      for (const party of ['GUEST', 'DOULA'] as const) {
        // Chaque message n'a qu'un seul lecteur possible
        if ((party === 'GUEST' && kind === 'HANDED_OVER') || (party === 'DOULA' && kind === 'REASSIGNED')) continue
        const { subject, calendar } = buildCallMail({ ...base, call, kind, party })
        // La marque seule, et l'adresse de son espace
        const event = calendar ? `${calendar.event.title} ${calendar.event.description}`.replace('YourFavoriteDoula', '') : ''
        expect(calendar?.event.title ?? 'Rendez-vous YourFavoriteDoula').toBe('Rendez-vous YourFavoriteDoula')
        expect(calendar?.event.url ?? '').not.toMatch(/[?#]|token|jeton/)
        expect(subject + event, kind).not.toMatch(/doula|grossesse|enceinte|bébé|bebe|naissance|accouch|mère|maman/i)
        expect(subject, kind).not.toMatch(/undefined|\{|Nina/)
      }
    }
  })

  it('l\'annulation porte le mot de la doula, échappé', () => {
    const mail = buildCallMail({ ...base, call, kind: 'CANCELLED', party: 'GUEST', note: 'Je suis "malade" & désolée' })
    expect(mail.html).toContain('&#34;malade&#34; &#38;')
    expect(mail.calendar).toMatchObject({ method: 'CANCEL', event: { id: 'x' } })
  })

  it('un rappel mène à la salle, et propose de déplacer ou d\'annuler dans l\'espace', () => {
    const { text, calendar } = buildCallMail({ ...base, call, kind: 'HOUR_BEFORE', party: 'GUEST' })
    for (const path of ['/espace/appel/x', '/espace/rendez-vous/appel?action=deplacer', '/espace/rendez-vous/appel?action=annuler']) expect(text).toContain(`https://site.example${path}`)
    expect(calendar).toBeUndefined()
  })

  it('le mot après l\'appel : celui de la doula, une autre piste, et jamais l\'étiquette', () => {
    const mail = buildCallMail({ ...base, call: { ...call, notSuitableNote: 'NOTE-INTERNE' }, kind: 'FOLLOW_UP', party: 'GUEST', note: 'Merci pour ce moment.', lead: 'ARTICLES' })
    expect(mail.text).toContain('Merci pour ce moment.')
    expect(mail.text).toContain('https://site.example/articles')
    for (const kind of ['FOLLOW_UP', 'MISSED'] as const) {
      const { text, subject } = buildCallMail({ ...base, call: { ...call, notSuitableNote: 'NOTE-INTERNE' }, kind, party: 'GUEST' })
      expect(text + subject).not.toMatch(/adapté|NOTE-INTERNE|absen|manqué|oubli/i)
    }
  })
})

describe('durée de conservation', () => {
  it('refuse toute valeur absente, nulle ou invalide', () => {
    for (const value of [undefined, null, 0, -5, 29, 3651, 30.5, Number.NaN, Infinity, '365', '']) expect(getRetentionDays(value), String(value)).toBeNull()
    expect(getRetentionDays(365)).toBe(365)
  })
})

it('une erreur échappée ne montre jamais son message', () => {
  const line = describeUncaught('worker', Object.assign(new Error('nina@example.com'), { code: 'P2002' }))
  expect(line).toContain('P2002')
  expect(line).not.toContain('nina')
  expect(describeUncaught('worker', 'nina@example.com')).not.toContain('nina')
})
