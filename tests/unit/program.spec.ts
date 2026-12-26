import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createLocalMedia } from '../../server/utils/media/local'
import { MEDIA_TTL } from '../../server/utils/media/provider'
import { CHUNK, getByteRange } from '../../server/utils/media/range'
import { getModuleOpening, getOpening, getSessionOf } from '../../server/utils/module-openings'
import { cleanCaptions, hasDraftText, parseModuleText } from '../../server/utils/module-text'
import { getContentState, getReference } from '../../server/utils/program'
import { roundTotal } from '../../server/utils/program-totals'
import { pickSource } from '../../shared/utils/program'

const iso = (value: number | Date) => new Date(value).toISOString()
const d = (text: string) => new Date(text)

describe('ouverture d\'un module', () => {
  it('à minuit chez elle, même quand l\'heure change entre l\'ouverture et la séance', () => {
    // Printemps : 23 h de moins. Automne : 25 h de plus. Toujours minuit pile.
    expect(iso(getOpening(d('2027-03-30T17:00:00Z'), 'Europe/Paris', 3))).toBe('2027-03-26T23:00:00.000Z')
    expect(iso(getOpening(d('2027-03-30T17:00:00Z'), 'Europe/Paris', 1))).toBe('2027-03-28T22:00:00.000Z')
    expect(iso(getOpening(d('2027-11-02T18:00:00Z'), 'Europe/Paris', 3))).toBe('2027-10-29T22:00:00.000Z')
    expect(iso(getOpening(d('2027-11-02T18:00:00Z'), 'Europe/Paris', 1))).toBe('2027-10-31T23:00:00.000Z')
  })

  it('dans deux fuseaux, la même séance ne tombe pas le même jour', () => {
    const session = d('2027-03-29T23:30:00Z')
    expect(iso(getOpening(session, 'Europe/Paris', 3))).toBe('2027-03-26T23:00:00.000Z') // mardi 30 à Paris
    expect(iso(getOpening(session, 'America/Martinique', 3))).toBe('2027-03-26T04:00:00.000Z') // lundi 29 à Fort-de-France
  })

  it('un délai raccourci ne referme rien, un délai allongé ouvre tout de suite', () => {
    const session = d('2027-02-20T18:00:00Z'), zone = 'Europe/Paris'
    const ten = { since: d('2027-01-01T00:00:00Z'), days: 10 }
    const opened = '2027-02-09T23:00:00.000Z'
    expect(iso(getModuleOpening(session, zone, [ten], d('2027-02-01T00:00:00Z')))).toBe(opened)
    // Raccourci après l'ouverture : elle reste ouverte. Raccourci avant : la nouvelle date compte.
    expect(iso(getModuleOpening(session, zone, [ten, { since: d('2027-02-12T00:00:00Z'), days: 1 }], d('2027-02-13T00:00:00Z')))).toBe(opened)
    expect(iso(getModuleOpening(session, zone, [ten, { since: d('2027-02-05T00:00:00Z'), days: 1 }], d('2027-02-13T00:00:00Z')))).toBe('2027-02-18T23:00:00.000Z')
    // Allongé : ouvert au moment du changement, pas dans le passé
    const longer = d('2027-02-01T10:00:00Z')
    expect(iso(getModuleOpening(session, zone, [{ since: longer, days: 30 }], d('2027-02-01T10:00:01Z')))).toBe(iso(longer))
    // Un changement prévu plus tard ne compte pas encore ; sans réglage, trois jours
    expect(iso(getModuleOpening(session, zone, [{ since: d('2027-03-01T00:00:00Z'), days: 30 }], d('2027-02-01T00:00:00Z')))).toBe('2027-02-16T23:00:00.000Z')
  })

  it('moins de séances que de modules : la dernière séance, puis le début du groupe', () => {
    const startsAt = d('2027-01-01T10:00:00Z'), sessions = [d('2027-01-02T10:00:00Z'), d('2027-01-09T10:00:00Z')].map((startsAt, index) => ({ startsAt, position: index + 1, dates: [] }))
    expect([1, 2, 6].map(position => iso(getSessionOf({ startsAt, sessions }, position).startsAt).slice(0, 10))).toEqual(['2027-01-02', '2027-01-09', '2027-01-09'])
    expect(getSessionOf({ startsAt, sessions: [] }, 1)).toEqual({ startsAt, dates: [] })
  })
})

describe('texte d\'un module', () => {
  it('découpe en parties, paragraphes et listes', () => {
    expect(parseModuleText('Avant.\n\n## Une\r\nLigne un\nligne deux\n\n- a\n- b\n\n## Vide\n\n## Deux\nFin.')).toEqual([
      { title: null, minutes: 1, blocks: [{ kind: 'text', text: 'Avant.' }] },
      { title: 'Une', minutes: 1, blocks: [{ kind: 'text', text: 'Ligne un ligne deux' }, { kind: 'list', items: ['a', 'b'] }] },
      { title: 'Deux', minutes: 1, blocks: [{ kind: 'text', text: 'Fin.' }] },
    ])
    expect(parseModuleText(`## Long\n${'mot '.repeat(480)}`)[0]!.minutes).toBe(3)
  })

  it('un piège reste du texte : ni balise, ni lien, ni caractère qui retourne le sens', () => {
    const [part] = parseModuleText('## <img src=x onerror=alert(1)>\n<script>alert(1)</script> [ici](javascript:alert(1)) \u202Eabc\u200B')
    expect(part).toEqual({ title: '<img src=x onerror=alert(1)>', minutes: 1, blocks: [{ kind: 'text', text: '<script>alert(1)</script> [ici](javascript:alert(1)) abc' }] })
  })

  it('sous-titres : seulement du temps et du texte', () => {
    const source = 'WEBVTT\n\nSTYLE\n::cue { background: url(https://piege.fr) }\n\nNOTE secret\n\n1\n00:00.000 --> 00:02.000 position:0% line:0\n<v Awa><b>Bonjour</b> & <script>x</script>'
    expect(cleanCaptions(source)).toBe('WEBVTT\n\n00:00.000 --> 00:02.000\n&lt;v Awa&gt;&lt;b&gt;Bonjour&lt;/b&gt; &amp; &lt;script&gt;x&lt;/script&gt;\n')
    expect(cleanCaptions('')).toBeNull()
  })

  it('publié seulement relu, nommé, daté et sans texte provisoire', () => {
    const now = d('2027-01-10T00:00:00Z'), past = d('2027-01-01T00:00:00Z')
    const good = { title: 'Titre', summary: 'Phrase.', body: 'Texte.', transcript: '', captions: '', weeklyAction: '', reviewerName: 'Claire M.', reviewedAt: past, publishedAt: past }
    const state = (changes: object) => getContentState({ translations: [{ ...good, ...changes }] } as unknown as Parameters<typeof getContentState>[0], now)
    expect(state({})).toBe('ready')
    for (const bad of [{ publishedAt: null }, { publishedAt: d('2027-02-01') }, { reviewerName: null }, { reviewerName: ' ' }, { reviewerName: 'À COMPLÉTER' }, { reviewedAt: null }, { reviewedAt: d('2027-02-01') }, { body: 'À VALIDER' }, { transcript: 'à relire' }, { captions: 'À valider' }, { weeklyAction: 'Lorem ipsum' }]) expect(state(bad), JSON.stringify(bad)).toBe('draft')
    expect(getContentState({ translations: [] }, now)).toBe('draft')
    expect(hasDraftText(null, 'Rien à dire')).toBe(false)
  })
})

describe('fichiers', () => {
  it('un morceau à la fois, jamais hors du fichier', () => {
    const size = CHUNK * 3
    expect(getByteRange(undefined, size)).toBeNull()
    expect(getByteRange('bytes=0-', size)).toEqual({ start: 0, end: CHUNK - 1 })
    expect(getByteRange(`bytes=${size - 10}-`, size)).toEqual({ start: size - 10, end: size - 1 })
    expect(getByteRange('bytes=-10', size)).toEqual({ start: size - 10, end: size - 1 })
    expect(getByteRange('bytes=5-5', size)).toEqual({ start: 5, end: 5 })
    for (const bad of [`bytes=${size}-`, 'bytes=9-2', 'bytes=-0']) expect(getByteRange(bad, size), bad).toBe('invalid')
    for (const ignored of ['bytes=-', 'bytes=0-1,5-6', 'octets=0-1', 'bytes=../x']) expect(getByteRange(ignored, size), ignored).toBeNull()
  })

  it('l\'adresse ne sert qu\'à une personne, dix minutes, sans rien laisser changer', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'medias-'))
    await writeFile(join(folder, 'demo.mp3'), 'son')
    const env = { APP_URL: 'http://localhost:3000', AUTH_KEY: Buffer.alloc(32, 1).toString('base64') }, media = createLocalMedia(env, folder), now = d('2027-01-10T10:00:00Z')
    const request = { userId: 'nina', module: 'nourrir-bebe', kind: 'audio' as const, assetId: 'demo' }
    const { sources: [source], expiresAt } = (await media.getSources(request, now))!
    const token = source!.src.split('token=')[1]!, later = (ms: number) => new Date(now.getTime() + ms)
    expect(expiresAt).toEqual(later(MEDIA_TTL))
    expect(await media.open(token, 'nina', later(MEDIA_TTL - 1))).toMatchObject({ module: 'nourrir-bebe', kind: 'audio', size: 3 })
    expect(await media.open(token, 'nina', later(MEDIA_TTL))).toBeNull()
    expect(await media.open(token, 'awa', now)).toBeNull()
    const [payload, signature] = token.split('.') as [string, string]
    // La personne n'est pas lisible dans l'adresse ; en changer un morceau la casse
    expect(Buffer.from(payload, 'base64url').toString()).not.toContain('nina')
    const forged = Buffer.from(JSON.stringify(['nourrir-bebe', 'audio', '../../.env', 0, 9e15])).toString('base64url')
    for (const bad of [`${forged}.${signature}`, `${payload}.${'A'.repeat(43)}`, payload, `${token}.x`, '']) expect(await media.open(bad, 'nina', now), bad).toBeNull()
    expect(await createLocalMedia({ ...env, AUTH_KEY: Buffer.alloc(32, 2).toString('base64') }, folder).open(token, 'nina', now)).toBeNull()
    for (const assetId of ['../demo', 'demo/..', '', 'absent']) expect(await media.getSources({ ...request, assetId }, now), assetId).toBeNull()
  })

  it('refuse de démarrer ailleurs que sur cette machine', () => {
    expect(() => createLocalMedia({ APP_URL: 'https://exemple.fr', AUTH_KEY: Buffer.alloc(32, 1).toString('base64') })).toThrow('Médias locaux refusés')
  })
})

describe('petites décisions', () => {
  const sources = [720, 360].flatMap(height => [{ src: `w${height}`, type: 'video/webm', height }, { src: `m${height}`, type: 'video/mp4', height }])
  it('choisit 360p sur petit écran, et garde ce que le navigateur sait lire', () => {
    const pick = (options: object) => pickSource(sources, { quality: 'auto', isLight: false, canPlay: type => type === 'video/mp4', ...options })?.src
    expect([pick({}), pick({ isLight: true }), pick({ ceiling: 360 }), pick({ quality: 720, isLight: true }), pick({ quality: 240 })]).toEqual(['m720', 'm360', 'm360', 'm720', 'm360'])
    expect(pick({ canPlay: () => false })).toBeUndefined()
  })
  it('un total ne désigne jamais une personne', () => {
    expect([0, 4, 5, 9, 10, 23].map(roundTotal)).toEqual([null, null, 5, 5, 10, 20])
  })
  it('la référence ne contient qu\'un bout d\'identifiant', () => {
    expect(getReference('0190aaaa-bbbb-7ccc-8ddd-eeee1234abcd')).toBe('1234\u00A0ABCD')
  })
})
