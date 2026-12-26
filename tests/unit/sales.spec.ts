import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import type { Redis } from 'ioredis'
import { describe, expect, it } from 'vitest'
import charter from '../../i18n/pages/charte.fr.json'
import terms from '../../i18n/pages/conditions-de-vente.fr.json'
import fr from '../../i18n/locales/fr.json'
import { buildNotification, createSimulated } from '../../server/utils/payments/simulated'
import { buildSaleMail } from '../../server/utils/sale-mails'
import { proposalSchema } from '../../server/utils/proposal-input'
import { csvCell } from '../../server/utils/sales'
import { getZoneCountry } from '../../server/utils/zone-country'
import { CHARTER_VERSION, getSaleNumber, getSchedule, splitAmount, TERMS_VERSION } from '../../shared/utils/sales'

const day = (date: Date) => date.toISOString().slice(0, 10)

describe('partage en trois fois', () => {
  it('149 € et 490 €, au centime près', () => {
    expect(splitAmount(14900, 3)).toEqual([4967, 4967, 4966])
    expect(splitAmount(49000, 3)).toEqual([16334, 16333, 16333])
    expect(splitAmount(49000, 1)).toEqual([49000])
  })

  it('la somme est toujours exacte, et deux parts diffèrent d\'un centime au plus', () => {
    for (let total = 3; total < 3000; total++) {
      const parts = splitAmount(total, 3)
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total)
      expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1)
    }
  })

  it('30 et 60 jours après l\'achat, même en changeant de mois, d\'année ou en année bissextile', () => {
    const dates = (from: string) => getSchedule(14900, 3, new Date(from)).map(({ dueAt }) => day(dueAt))
    expect(dates('2027-01-31T10:00:00Z')).toEqual(['2027-01-31', '2027-03-02', '2027-04-01'])
    expect(dates('2026-12-15T10:00:00Z')).toEqual(['2026-12-15', '2027-01-14', '2027-02-13'])
    expect(dates('2028-01-30T10:00:00Z')).toEqual(['2028-01-30', '2028-02-29', '2028-03-30'])
  })
})

describe('demande d\'une doula', () => {
  const id = '0198f1a4-0000-7000-8000-000000000000'
  const good = { callId: id, offerId: id, cohortId: null, installments: 3 }
  it('aucun prix, aucune remise, aucun champ en trop', () => {
    expect(proposalSchema.safeParse(good).success).toBe(true)
    for (const extra of [{ priceCents: 1 }, { currency: 'XOF' }, { email: 'x@example.com' }, { doulaId: id }, { installments: 2 }, { callId: 'x' }]) expect(proposalSchema.safeParse({ ...good, ...extra }).success, JSON.stringify(extra)).toBe(false)
  })
})

describe('textes acceptés', () => {
  const mark = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12)
  it.each([
    ['conditions de vente', TERMS_VERSION, 'vente-2', mark(terms), 'c049ec5d57ea'],
    ['charte', CHARTER_VERSION, 'charte-1', mark(charter), 'e61dd026c0fd'],
  ])('%s : le texte est celui de sa version', (_, version, expected, current, known) => {
    expect(version).toBe(expected)
    expect(current, 'texte modifié : changer aussi la version dans shared/utils/sales.ts').toBe(known)
  })
})

describe('prestataire simulé', () => {
  const AUTH_KEY = Buffer.alloc(32, 3).toString('base64')
  const make = (APP_URL: string) => createSimulated({} as Redis, { APP_URL, AUTH_KEY })
  it('refuse d\'exister ailleurs que sur cette machine', () => {
    for (const url of ['https://yourfavoritedoula.com', 'https://localhost.exemple.fr', 'https://192.168.1.4']) expect(() => make(url), url).toThrow('Paiement simulé refusé')
    expect(make('https://localhost:3443').name).toBe('simulated')
  })

  it('notification : signée, récente et intacte, sinon rien', () => {
    const provider = make('http://localhost:3000'), now = new Date('2027-01-10T12:00:00Z')
    const { body, signature } = buildNotification(AUTH_KEY, 'test_page_x', 'evt', now)
    const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
    expect(provider.verifyNotification(body, signature, at(4))).toEqual({ id: 'evt', type: 'payment.updated', providerId: 'test_page_x' })
    for (const minutes of [6, -6]) expect(provider.verifyNotification(body, signature, at(minutes))).toBeNull()
    expect(provider.verifyNotification(body.replace('test_page_x', 'test_page_y'), signature, now)).toBeNull()
    for (const bad of [undefined, '', 't=1,v1=', signature.replace(/v1=./, 'v1=g'), `${signature}0`, signature.replace(/t=\d/, 't=9')]) expect(provider.verifyNotification(body, bad, now), String(bad)).toBeNull()
    expect(provider.verifyNotification(body, buildNotification(Buffer.alloc(32, 4).toString('base64'), 'test_page_x', 'evt', now).signature, now)).toBeNull()
  })
})

describe('relevé pour un tableur', () => {
  it('une formule cachée devient du texte', () => {
    for (const trap of ['=1+1', '+33', '-2', '@SUM(A1)', '\t=1', ' =cmd|x', '|calc', '\n=1']) expect(csvCell(trap), trap).toMatch(/^"'/)
    expect(csvCell('Awa "la" doula')).toBe('"Awa ""la"" doula"')
    expect(csvCell('a\r\nb;c')).toBe('"a b;c"')
    expect(csvCell(12)).toBe('12')
  })
})

describe('messages', () => {
  const id = '0198f1a4-0000-7000-8000-0000abcdef12'
  it('objets neutres : rien ne révèle une grossesse, et jamais « facture »', () => {
    const at = new Date('2027-01-10T12:00:00Z')
    for (const kind of ['PROPOSAL', 'WELCOME', 'RECEIPT', 'INSTALLMENT_SOON', 'INSTALLMENT_FAILED', 'REMINDER_ONE', 'REMINDER_TWO', 'SUSPENDED', 'REFUNDED', 'PROBLEM'] as const) {
      const mail = buildSaleMail({
        kind, siteUrl: 'https://site.test', token: 'jeton', amountCents: 4967, reader: { email: 'nina@example.com', firstName: 'Nina', timezone: 'Europe/Paris' },
        proposal: { id, status: 'SENT', expiresAt: at, callDoula: { firstName: 'Awa' }, call: null } as never,
        payment: { id, amountCents: 4967, installmentNumber: 2, dueAt: at, paidAt: at, status: 'PAID' } as never,
        order: { id, currency: 'EUR', installmentCount: 3, offer: 'Accompagnement en groupe', doula: 'Awa' },
      })
      expect(mail.subject, kind).not.toMatch(/doula|grossesse|b[ée]b[ée]|maman|enceinte|accouche|naissance/i)
      expect(mail.text + mail.html, kind).not.toMatch(/facture|undefined|null|\{\w+\}/i)
      expect(mail.text, kind).toContain('Nina')
    }
  })

  it('le numéro d\'une vente est court et neutre', () => expect(getSaleNumber(id)).toBe('YFD-ABCDEF12'))
  it('aucun texte d\'écran ne parle de facture', () => expect(JSON.stringify([fr.sale, fr.purchases, fr.testPay])).not.toMatch(/facture/i))
  it('fuseau inconnu : un pays neutre, sans erreur', () => {
    expect(getZoneCountry('Africa/Dakar')).toBe('SN')
    expect(getZoneCountry('America/Toronto')).toBe('CA')
    expect(getZoneCountry('Inconnu/Ville')).toMatch(/^[A-Z]{2}$/)
  })
})

it('le code métier ne nomme aucun prestataire', async () => {
  const files = (await readdir('server', { recursive: true })).filter(file => file.endsWith('.ts') && !file.startsWith('utils/payments/'))
  for (const file of files) expect((await readFile(`server/${file}`, 'utf8')).replace(/^\s*(?:\/\/|\/?\*).*$/gm, ''), file).not.toMatch(/stripe/i)
})
