import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getCodeIssues } from '../../scripts/publication'
import charter from '../../prisma/depart/charte.json'
import terms from '../../prisma/depart/conditions-de-vente.json'
import privacy from '../../prisma/depart/confidentialite.json'
import contents from '../../prisma/depart/contenus.json'
import notice from '../../prisma/depart/mentions-legales.json'
import { BASE_ALERT, BASE_LISTENING, nestAlert, nestListening } from '../../server/utils/contents/alert'
import { findProblems, getBodySchema } from '../../server/utils/contents/clean'
import { getStartBody } from '../../server/utils/contents/start'
import { listBlockTexts } from '../../shared/utils/blocks'
import type { Block } from '../../shared/utils/blocks'
import { SINGLE_CONTENTS } from '../../shared/utils/content-fields'
import alert from '../../i18n/pages/signes-alerte.fr.json'
import sources from '../../i18n/pages/sources-alerte.json'
import { buildRobots, buildSitemap, getRobotsTag } from '../../server/utils/robots'

describe('contenus à fournir', () => {
  it('« À VALIDER » oublié dans un fichier de textes est trouvé, sauf dans ceux que l\'administration corrige', async () => {
    const root = await mkdtemp(join(tmpdir(), 'textes-'))
    for (const folder of ['locales', 'mails', 'pages']) await mkdir(join(root, 'i18n', folder), { recursive: true })
    for (const file of ['pause.fr.json', 'ecoute.fr.json']) await writeFile(join(root, 'i18n/pages', file), JSON.stringify({ a: { b: 'À VALIDER : une phrase' } }))
    expect(getCodeIssues(root)).toEqual([{ where: 'i18n/pages/pause.fr.json, a.b' }])
    expect(getCodeIssues().every(({ where }) => /^i18n\/\w+\/[\w.-]+\.json, /.test(where))).toBe(true)
  })
})

describe('reprise des contenus écrits avant l\'étape 10', () => {
  const listTexts = (value: unknown): string[] => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(listTexts) : []
  /** Les fichiers d'avant sont gardés tels quels dans prisma/depart/ : chaque phrase doit se retrouver dans la base. */
  it('chaque phrase des quatre pages légales est reprise, dans le même ordre', () => {
    for (const [key, file] of Object.entries({ 'legal:mentions': notice, 'legal:confidentialite': privacy, 'legal:conditions': terms, 'legal:charte': charter })) {
      const before = [file.title, file.description, file.lead, ...file.sections.flatMap(({ title, body }) => [title, ...body.flatMap(part => typeof part === 'string' ? [part] : 'list' in part ? part.list as string[] : [])])]
      const { title, description, lead, body } = getStartBody('LEGAL', key) as { title: string, description: string, lead: string, body: Block[] }
      expect([title, description, lead, ...body.flatMap(listBlockTexts)], key).toEqual(before)
    }
  })

  it('aucun contenu du site n\'est perdu, et le nettoyage n\'y change rien', () => {
    const kept = SINGLE_CONTENTS.flatMap(({ kind, key }) => listTexts(getStartBody(kind, key)))
    // Portrait et textes de la doula : vides jusqu'ici, ils s'écrivent dans son profil. Durées : dans « Réglages ».
    for (const [name, { value }] of Object.entries(contents)) for (const text of listTexts(value).filter(text => !/^(?:i18n\/pages\/|account, dans )/.test(text))) expect(kept, name).toContain(text.replaceAll('{price}', '{prix}'))
    for (const { kind, key } of SINGLE_CONTENTS) {
      const body = getStartBody(kind, key)
      expect(getBodySchema(kind, key).parse(body), key).toEqual(body)
    }
  })

  it('signes d\'alerte et lieux d\'écoute : aller et retour sans différence', () => {
    expect(nestAlert(getStartBody('ALERT', 'alert:signes')).countries).toEqual(BASE_ALERT.countries)
    expect(findProblems('ALERT', 'alert:signes', getStartBody('ALERT', 'alert:signes'))).toEqual([])
    expect(findProblems('LISTENING', 'listening:lieux', getStartBody('LISTENING', 'listening:lieux'))).toEqual([])
    expect(nestListening(getStartBody('LISTENING', 'listening:lieux')).countries).toEqual(BASE_LISTENING.countries)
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
    for (const path of ['/articles', '/articles/dormir-un-peu', '/doulas']) expect(getRobotsTag(path, true), path).toBeUndefined()
    for (const path of ['/connexion', '/connexion/lien', '/espace', '/doula', '/espace/compte', '/api/session', '/charte/', '//']) expect(getRobotsTag(path, true), path).toContain('noindex')
  })

  it('ni robots.txt ni le sitemap ne nomment une adresse privée', () => {
    const files = buildRobots('https://site.test', true) + buildSitemap('https://site.test')
    expect(files).toContain('Sitemap: https://site.test/sitemap.xml')
    expect(files).not.toMatch(/espace|doula<|connexion|compte|dev/)
  })
})
