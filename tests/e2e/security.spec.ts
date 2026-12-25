import { readdir, readFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }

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
    const req = httpRequest(`${baseURL}/api/health`, { method: 'POST', headers: { 'Transfer-Encoding': 'chunked' } })
    req.on('response', response => resolve(response.statusCode)).on('error', reject)
    req.end('x')
  })
  expect(status).toBe(411)
})

test('les maquettes /dev/design n\'existent pas en production', async ({ request }) => {
  for (const path of ['/dev/design', '/dev/design/facade', '/dev/design/facade/connexion', '/facade/lieu.bin', '/logo/navbar.svg', '/facade/images/scene-1-haut.webp']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }

  const files = (await readdir('.output', { recursive: true, withFileTypes: true }))
    .filter(file => file.isFile() && !file.parentPath.includes('node_modules'))
    .map(file => join(file.parentPath, file.name))
  expect(files.length).toBeGreaterThan(10)
  for (const file of files) {
    expect(file).not.toMatch(/design|facade|gsap|lenis|familjen/i)
    if (/\.(m?js|css|html|json)$/.test(file)) {
      expect(await readFile(file, 'utf8'), file).not.toMatch(/dev\/design|dev-design|ScrollTrigger|WebGLRenderer|lenis/)
    }
  }
})
