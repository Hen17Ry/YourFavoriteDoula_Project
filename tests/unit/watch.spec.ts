import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTransport } from '@sentry/node'
import { afterAll, describe, expect, it } from 'vitest'
import texts from '../../i18n/pages/equipe.fr.json'
import { cleanEvent, cleanRoute, flushReports, readFrames, reportError, startReports } from '../../server/utils/error-report'
import { readAlerts, readBackup } from '../../server/utils/service-state'
import { countView, getUsagePage } from '../../server/utils/usage'
import { writeMetrics } from '../../worker/metrics'

/** Tout ce qu'une erreur pourrait emporter. Rien de cela ne doit sortir. */
const SECRETS = ['nina@example.com', 'Nina', 'contractions depuis lundi', 'session-secrete', 'jeton-secret-0123456789', '203.0.113.7', 'mot-de-passe', '0198c1f2-aaaa-7bbb-8ccc-0123456789ab']
const sent: string[] = []
afterAll(flushReports)

describe('filtre avant GlitchTip', () => {
  it('reconstruit l\'événement : aucun nom, e-mail, texte, cookie, jeton, adresse ou formulaire ne passe', () => {
    const [email, name, text, cookie, token, ip, password, id] = SECRETS as [string, string, string, string, string, string, string, string]
    const event = cleanEvent({
      message: text, server_name: 'machine-de-nina', user: { email, id, username: name, ip_address: ip },
      request: { url: `https://site.example/connexion/lien?token=${token}`, cookies: { session: cookie }, headers: { cookie, 'authorization': token, 'x-forwarded-for': ip }, data: { note: text, password }, query_string: `token=${token}`, env: { REMOTE_ADDR: ip } },
      breadcrumbs: [{ message: `${name} : ${text}`, data: { email } }], extra: { note: text, email }, contexts: { profil: { name, email }, trace: { trace_id: 'a', span_id: 'b' } },
      tags: { source: 'site', status: '500', method: 'POST', route: '/api/notes', code: 'P2002', mail: email, prenom: name },
      transaction: `/espace/${id}`, fingerprint: [email], modules: { x: '1' }, release: 'v1.2', environment: 'public',
      exception: { values: [{ type: 'Error', value: `Échec pour ${email} : ${text}`, mechanism: { type: 'x', handled: false, data: { email } }, stacktrace: { frames: [
        { filename: '/app/server/index.mjs', function: 'save', lineno: 3, vars: { email, note: text }, context_line: `const x = '${email}'`, pre_context: [text], post_context: [password] },
        { filename: `/app/${email}`, function: name, lineno: 1 },
      ] } }] },
    })
    const out = JSON.stringify(event)
    for (const secret of SECRETS) expect(out, secret).not.toContain(secret)
    expect(out).not.toMatch(/machine-de|breadcrumbs|request|"user"|extra|contexts|vars|context_line|modules/)
    // Ce qui sert à réparer reste
    expect(event).toMatchObject({ tags: { source: 'site', status: '500', method: 'POST', route: '/api/notes', code: 'P2002' }, exception: { values: [{ type: 'Error', value: 'P2002', stacktrace: { frames: [{ filename: '/app/server/index.mjs', function: 'save', lineno: 3 }] } }] } })
    expect(cleanEvent({ message: text })).toBeNull()
  })

  it('ce qui part vraiment, octet par octet, ne contient rien non plus', async () => {
    startReports({
      dsn: 'http://0123456789abcdef0123456789abcdef@127.0.0.1:9/1', environment: 'essai',
      transport: options => createTransport(options, async ({ body }) => {
        sent.push(typeof body === 'string' ? body : Buffer.from(body).toString('utf8'))
        return { statusCode: 200 }
      }),
    })
    const [email, name, text] = SECRETS as [string, string, string]
    const error = Object.assign(new Error(`${name} ${email} : ${text}`), { code: 'P2002', meta: { email }, cause: new Error(email) })
    reportError('site', error, { status: 500, method: 'POST', path: `/api/clients/${SECRETS[7]}/note?token=${SECRETS[4]}` })
    reportError('worker', email)
    await flushReports()
    const out = sent.join('\n')
    expect(out).toContain('P2002')
    expect(out).toContain('/api/clients/…/note')
    expect(out).toContain('watch.spec.ts')
    for (const secret of SECRETS) expect(out, secret).not.toContain(secret)
    expect(out).not.toMatch(/"(?:user|request|breadcrumbs|server_name|modules|contexts|extra)"/)
  })

  it('une adresse perd ses identifiants, une pile garde fichier et ligne', () => {
    expect(cleanRoute('/api/doula/clients/0198c1f2-aaaa-7bbb-8ccc-0123456789ab?x=nina')).toBe('/api/doula/clients/…')
    expect(readFrames('Error: nina@example.com\n    at save (/app/server/a.mjs:12:3)\n    at async file:///app/server/b.mjs:4:1\n    at nina@example.com')).toMatchObject([{ filename: '/app/server/b.mjs', lineno: 4 }, { filename: '/app/server/a.mjs', function: 'save', lineno: 12 }])
  })
})

describe('suivi technique', () => {
  it('écrit des mesures que Prometheus sait lire', () => {
    expect(writeMetrics({ yfd_rooms_open: 2, yfd_events_total: [[{ event: 'login_failed' }, 3]] })).toBe('# TYPE yfd_rooms_open gauge\nyfd_rooms_open 2\n# TYPE yfd_events_total counter\nyfd_events_total{event="login_failed"} 3\n')
  })

  it('lit l\'état de la dernière sauvegarde, et ne croit pas un fichier abîmé', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'etat-'))
    try {
      expect(await readBackup(undefined)).toBeNull()
      expect(await readBackup(folder)).toBeNull()
      await writeFile(join(folder, 'sauvegarde.json'), '{"resultat":"mauvais","etape":"chiffrement","motif":"nuit","fin":1800000000,"derniereBonne":1799900000,"octets":10,"lignes":2,"copie":"en échec"}')
      expect(await readBackup(folder)).toEqual({ isGood: false, at: new Date(1_800_000_000_000), lastGood: new Date(1_799_900_000_000), bytes: 10, copy: 'failed' })
      await writeFile(join(folder, 'sauvegarde.json'), '{"resultat":')
      expect(await readBackup(folder)).toBeNull()
    }
    finally {
      await rm(folder, { recursive: true })
    }
  })

  it('chaque alerte a son geste, et un nom lisible dans l\'administration', async () => {
    const rules = await readFile('deploiement/suivi/alertes.yml', 'utf8')
    const names = [...rules.matchAll(/- alert: (\w+)/g)].map(([, name]) => name!)
    expect(names.length).toBeGreaterThan(5)
    expect(rules.match(/^ {10}faire: /gm)).toHaveLength(names.length)
    expect(rules.match(/^ {10}resume: /gm)).toHaveLength(names.length)
    for (const name of names) expect(texts.admin.service.alertNames, name).toHaveProperty(name)
    const reply = (body: unknown) => (async () => Response.json(body)) as unknown as typeof fetch
    expect(await readAlerts('http://suivi', reply([{ labels: { alertname: 'SiteArrete' } }, { labels: { alertname: 'SiteArrete' } }]))).toEqual(['SiteArrete'])
    expect(await readAlerts('http://suivi', reply({ x: 1 }))).toBeNull()
    expect(await readAlerts(undefined)).toBeNull()
  })

  it('fréquentation : pages publiques seulement, jamais le titre d\'un article', () => {
    expect(['/', '/?utm=x', '/articles/apres-la-naissance', '/doulas', '/espace', '/connexion/lien?token=x', '/admin'].map(getUsagePage)).toEqual(['/', '/', '/articles/…', '/doulas', null, null, null])
    // Sans navigateur ou pour un robot : rien à compter, et rien ne casse
    countView({ method: 'GET', path: '/', status: 200, mode: 'navigate', agent: 'Googlebot' })
  })

  it('les migrations sans retour sont reconnues avant de toucher à la base', async () => {
    const { execFileSync } = await import('node:child_process')
    const folder = await mkdtemp(join(tmpdir(), 'sens-'))
    try {
      const { mkdir } = await import('node:fs/promises')
      const files = { '1_table': 'CREATE TABLE "a" ("id" UUID NOT NULL);', '2_colonne': 'ALTER TABLE "a" ADD COLUMN "b" TEXT;', '3_defaut': 'ALTER TABLE "a" ADD COLUMN "c" INTEGER NOT NULL DEFAULT 0;', '4_obligatoire': 'ALTER TABLE "a" ADD COLUMN "d" TEXT NOT NULL;', '5_retrait': 'ALTER TABLE "a" DROP COLUMN "b";', '6_nom': 'ALTER TABLE "a" RENAME TO "z";', '7_dur': 'ALTER TABLE "a" ALTER COLUMN "b" SET NOT NULL;' }
      for (const [name, sql] of Object.entries(files)) {
        await mkdir(join(folder, name))
        await writeFile(join(folder, name, 'migration.sql'), sql)
      }
      const out = execFileSync('bash', ['deploiement/migration/sens.sh', folder], { input: '1_table\n', encoding: 'utf8' })
      expect(out.trim().split('\n')).toEqual(['retour 2_colonne', 'retour 3_defaut', 'sans-retour 4_obligatoire', 'sans-retour 5_retrait', 'sans-retour 6_nom', 'sans-retour 7_dur'])
      expect((await readdir(folder)).length).toBe(7)
    }
    finally {
      await rm(folder, { recursive: true })
    }
  })
})
