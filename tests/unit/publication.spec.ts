import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { getPublicationIssues } from '../../scripts/publication'
import contents from '../../i18n/contenus/fr.json'
import alert from '../../i18n/pages/signes-alerte.fr.json'
import sources from '../../i18n/pages/sources-alerte.json'
import { buildRobots, buildSitemap, getRobotsTag } from '../../server/utils/robots'
import type { ContentEntry } from '../../shared/utils/content'
import { getContentStatus } from '../../shared/utils/content'

const now = new Date('2027-01-10T12:00:00Z')
const entry = (changes: Partial<ContentEntry>): ContentEntry => ({ label: 'x', reviewer: 'doula', value: 'Texte.', note: '', reviewedBy: 'Claire M.', reviewedOn: '2027-01-05', ...changes })

describe('contenus à fournir', () => {
  it.each([
    ['ready', {}],
    ['missing', { value: null }],
    ['missing', { value: '   ' }],
    ['missing', { value: { yes: ['a', ''] } }],
    ['fictional', { value: 'contact@example.com' }],
    ['fictional', { value: 'Adresse : À COMPLÉTER' }],
    ['unreviewed', { reviewedBy: null }],
    ['unreviewed', { reviewedBy: 'À COMPLÉTER' }],
    ['unreviewed', { reviewedOn: null }],
    ['unreviewed', { reviewedOn: '2027-02-30' }],
    ['unreviewed', { reviewedOn: '2028-01-01' }],
    ['unreviewed', { reviewedOn: '05/01/2027' }],
  ] as const)('%s : %o', (status, changes) => {
    expect(getContentStatus(entry(changes as Partial<ContentEntry>), now)).toBe(status)
  })

  it('la publication est refusée tant qu\'un contenu n\'est pas prêt', () => {
    const pending = Object.values(contents).filter(item => getContentStatus(item as ContentEntry) !== 'ready')
    expect(getPublicationIssues().length).toBeGreaterThanOrEqual(pending.length)
    for (const { label } of pending) expect(getPublicationIssues().map(issue => issue.label)).toContain(label)
  })
})

describe('signes d\'alerte', () => {
  type Sourced = { source: string | string[] }
  const find = (value: unknown): Sourced[] => value && typeof value === 'object'
    ? [...('source' in value ? [value as Sourced] : []), ...Object.values(value).flatMap(find)]
    : []

  it('chaque numéro et chaque signe a une source connue, recopiée dans la documentation', async () => {
    const doc = await readFile('docs/sources-signes-alerte.md', 'utf8')
    const items = find(alert) as (Sourced & { text?: string, number?: string })[]
    expect(items.length).toBeGreaterThan(50)
    for (const item of items) {
      const ids = [item.source].flat().map(source => source.split(':')[0])
      expect(ids.length).toBeGreaterThan(0)
      for (const id of ids) expect(sources.list.map(source => source.id)).toContain(id)
      expect(doc).toContain(item.number ?? item.text)
    }
    for (const { url } of sources.list) expect(doc).toContain(url)
  })

  it('chaque signe et chaque numéro porte une source', () => {
    const signs = alert.parts.flatMap(part => [...part.now, ...part.soon, ...(part.extra?.items ?? []), ...(part.words ?? [])])
    const numbers = alert.countries.flatMap(country => [...country.urgent, ...country.listen])
    for (const item of [...signs, ...numbers, ...alert.all, alert.other]) expect(item.source.length, JSON.stringify(item)).toBeGreaterThan(0)
  })
})

describe('moteurs de recherche', () => {
  it('rien n\'est proposé tant que la publication est refusée', () => {
    for (const path of ['/', '/signes-alerte', '/connexion']) expect(getRobotsTag(path, false)).toContain('noindex')
    expect(buildRobots('https://site.test', false)).not.toContain('Sitemap')
  })

  it('même publié, tout ce qui n\'est pas dans la liste reste caché', () => {
    expect(getRobotsTag('/', true)).toBeUndefined()
    expect(getRobotsTag('/charte?x=1', true)).toBeUndefined()
    for (const path of ['/connexion', '/connexion/lien', '/espace', '/doula', '/espace/compte', '/api/session', '/charte/', '//']) expect(getRobotsTag(path, true), path).toContain('noindex')
  })

  it('ni robots.txt ni le sitemap ne nomment une adresse privée', () => {
    const files = buildRobots('https://site.test', true) + buildSitemap('https://site.test')
    expect(files).toContain('Sitemap: https://site.test/sitemap.xml')
    expect(files).not.toMatch(/espace|doula<|connexion|compte|dev/)
  })
})

it('le paiement simulé bloque la publication, quoi qu\'il arrive dans les textes', () => {
  expect(getPublicationIssues().filter(({ label }) => label === 'Paiement')).toMatchObject([{ kind: 'fictional' }])
})
