import { readdir, readFile } from 'node:fs/promises'
import { request as httpsRequest } from 'node:https'
import { join } from 'node:path'
import { BASE, raw } from './client'
import { NUXT_PORT } from './server'
import { expect, test } from './test'
import { PUBLIC_PAGES } from '../../shared/utils/public-pages'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }

const NUXT = `http://127.0.0.1:${NUXT_PORT}`

test('chaque réponse porte les en-têtes de sécurité', async ({ request }) => {
  const html = await (await request.get('/')).text()
  const asset = html.match(/\/_nuxt\/[\w-]+\.js/)?.[0]
  expect(asset).toBeDefined()

  for (const path of ['/', asset!, '/api/health', '/page-inconnue', '/api/inconnue']) {
    const headers = (await request.get(path)).headers()
    expect(headers['content-security-policy'], path).toContain('frame-ancestors \'none\'')
    expect(headers['x-content-type-options'], path).toBe('nosniff')
    expect(headers['strict-transport-security'], path).toContain('max-age=31536000')
    expect(headers['referrer-policy'], path).toBeTruthy()
    expect(headers['x-powered-by'], path).toBeUndefined()
    expect(headers['access-control-allow-origin'], path).toBeUndefined()
  }
})

test('le nonce change à chaque page et couvre tous les scripts', async ({ request }) => {
  const nonces = []
  for (let i = 0; i < 2; i++) {
    const response = await request.get('/')
    const nonce = response.headers()['content-security-policy']!.match(/script-src 'self' 'nonce-([^']+)'/)?.[1]
    const scripts = (await response.text()).match(/<script[^>]*>/g) ?? []
    expect(scripts.length).toBeGreaterThan(0)
    for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`)
    nonces.push(nonce)
  }
  expect(nonces[0]).not.toBe(nonces[1])
})

test('un script injecté est bloqué, dans la page reçue comme dans le navigateur', async ({ page }) => {
  // Simule une faille : du code malveillant arrive dans la page envoyée par le serveur.
  await page.route('/', async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace('</main>', '<script>window.injected = "serveur"</script></main>')
    await route.fulfill({ response, body })
  })
  await page.goto('/')

  const injected = await page.evaluate(async () => {
    document.body.insertAdjacentHTML('beforeend', '<img src="data:," onerror="window.injected = \'attribut\'">')
    document.head.append(document.createRange().createContextualFragment('<script>window.injected = "navigateur"</script>'))
    await new Promise(resolve => setTimeout(resolve, 300))
    return (window as typeof window & { injected?: string }).injected
  })
  expect(injected).toBeUndefined()
})

test('une page inconnue affiche un message clair, sans détail technique', async ({ page, request }) => {
  const response = await page.goto('/page-inconnue')
  expect(response!.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1, name: fr.error.notFound.title })).toBeVisible()

  for (const path of ['/page-inconnue', '/api/inconnue', '/%E0%A4%A']) {
    const reply = await request.get(path)
    expect(reply.status(), path).toBeGreaterThanOrEqual(400)
    expect(await reply.text(), path).not.toMatch(/node_modules|\.mjs:\d|"stack"|at \w+ \(/)
  }
})

test('un corps de requête trop grand ou de taille inconnue est refusé', async ({ request, baseURL }) => {
  const tooBig = await request.post('/api/health', { data: 'x'.repeat(100 * 1024 + 1) })
  expect(tooBig.status()).toBe(413)

  const status = await new Promise((resolve, reject) => {
    const req = httpsRequest(`${baseURL}/api/health`, { rejectUnauthorized: false, method: 'POST', headers: { 'Transfer-Encoding': 'chunked' } })
    req.on('response', response => resolve(response.statusCode)).on('error', reject)
    req.end('x')
  })
  expect(status).toBe(411)
})

test('les maquettes n\'existent pas en production, et la 3D reste hors des autres pages', async ({ request }) => {
  for (const path of ['/dev/design', '/dev/design/facade', '/dev/design/facade/espace', '/dev/design/facade/application/plan', '/dev/design/doula/long']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }

  const files = (await readdir('.output', { recursive: true, withFileTypes: true }))
    .filter(file => file.isFile() && !file.parentPath.includes('node_modules'))
    .map(file => join(file.parentPath, file.name))
  expect(files.length).toBeGreaterThan(10)
  for (const file of files) {
    if (/\.(m?js|css|html|json)$/.test(file)) {
      expect(await readFile(file, 'utf8'), file).not.toMatch(/dev\/design|dev-design/)
    }
  }
})

test('pages publiques : ni l\'en-tête Host ni un paramètre n\'entre dans la page', async () => {
  const attack = '"><script>alert(1)</script>'
  const forged = { 'x-forwarded-host': 'evil.test', 'x-forwarded-proto': 'javascript' }
  // Par Caddy, puis directement sur Nuxt : Caddy ne lui passe pas un Host inconnu
  const ways = [{ headers: forged }, { base: NUXT, ip: '127.0.0.1', headers: { host: 'evil.test', ...forged } }]
  for (const path of [...PUBLIC_PAGES, '/connexion', '/inconnue']) for (const way of ways) {
    const response = await raw(`${path}?qualite=${encodeURIComponent(attack)}&retour=//evil.test&x=evil.test`, way)
    const html = response.body
    expect(html, path).toContain('</html>')
    expect(html, path).not.toContain('<script>alert')
    // Hors du nom de la page courante, que Nuxt garde dans ses données pour lui-même
    for (const [, url] of html.matchAll(/(?:href|src|content|action)="([^"]*)"/g)) expect(url, path).not.toMatch(/evil\.test|^javascript:/i)
    expect(response.headers.get('cache-control'), path).toContain('no-store')
    // Rien n'est publié tant que « pnpm check:publication » échoue
    expect(response.headers.get('x-robots-tag'), path).toContain('noindex')
  }
  const [robots, sitemap] = await Promise.all(['/robots.txt', '/sitemap.xml'].map(async path => (await raw(path, ways[1])).body)) as [string, string]
  expect(sitemap).toContain(`<loc>${BASE}/</loc>`)
  expect(robots + sitemap).not.toContain('evil.test')
  expect(robots).not.toContain('Sitemap')
})

test('signes d\'alerte : un seul script, court, avec son nonce', async ({ request }) => {
  const html = await (await request.get('/signes-alerte')).text()
  const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].filter(([, attributes]) => !attributes!.includes('application/json'))
  expect(scripts).toHaveLength(1)
  // Aucune liste des adresses privées
  for (const path of ['/', '/connexion']) expect(await (await request.get(path)).text(), path).not.toContain('speculationrules')
  expect(html).not.toMatch(/\/espace|\/doula/)
  expect(scripts[0]![1]).toMatch(/nonce="[^"]{20,}"/)
  expect(scripts[0]![1]).not.toContain('src=')
  for (const [link] of html.matchAll(/<a[^>]+href="https?:[^>]+>/g)) expect(link).toContain('rel="noopener noreferrer"')
})
