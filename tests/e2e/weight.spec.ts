import { expect, test } from './test'
import type { Page } from '@playwright/test'
import { giveProgram } from '../db/factories'
import { BASE, loginMother } from './client'

/** Limites de poids, en Ko réellement transférés. À ne relever qu'avec accord. */
const LIMITS = { mobileBefore3D: 450, desktop3D: 3000, alert: 60, module: 300 }

// Une seule mesure suffit : les tailles sont choisies ici, pas par le projet.
test.beforeEach(({ browserName }, info) => test.skip(browserName !== 'chromium' || info.project.name !== 'desktop'))

async function measure(page: Page) {
  const session = await page.context().newCDPSession(page)
  await session.send('Network.enable')
  const urls = new Map<string, string>()
  const sizes = new Map<string, number>()
  session.on('Network.responseReceived', ({ requestId, response }) => urls.set(requestId, response.url))
  session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => sizes.set(urls.get(requestId) ?? requestId, encodedDataLength))
  return () => ({
    total: [...sizes.values()].reduce((sum, size) => sum + size, 0) / 1024,
    list: [...sizes].sort((a, b) => b[1] - a[1]).map(([url, size]) => `${Math.round(size / 1024)} ${url.split('/').slice(3).join('/')}`),
  })
}

test('mobile : la page d\'accueil reste sous 450 Ko avant la 3D', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const read = await measure(page)
  await page.goto('/?qualite=fixe', { waitUntil: 'networkidle' })
  const { total, list } = read()
  console.log(`Mobile avant 3D : ${Math.round(total)} Ko\n  ${list.slice(0, 12).join('\n  ')}`)
  // Les noms de fichiers sont des empreintes : c'est le contenu qui dit si la 3D est arrivée
  const scripts = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(name => name.endsWith('.js')))
  for (const script of scripts) expect(await (await page.request.get(script)).text(), script).not.toMatch(/ScrollTrigger|WebGLRenderer/)
  expect(total).toBeLessThan(LIMITS.mobileBefore3D)
  await context.close()
})

test('mobile, 4G lente et processeur ralenti : LCP sous 2,5 s, CLS sous 0,1', { tag: '@lourd' }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  await session.send('Network.enable')
  await session.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 })
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto('/', { waitUntil: 'load' })
  const { lcp, cls } = await page.evaluate(() => new Promise<{ lcp: number, cls: number }>((resolve) => {
    let lcp = 0, cls = 0
    new PerformanceObserver(list => list.getEntries().forEach(entry => lcp = entry.startTime)).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver(list => list.getEntries().forEach(entry => cls += (entry as PerformanceEntry & { value: number }).value)).observe({ type: 'layout-shift', buffered: true })
    setTimeout(() => resolve({ lcp, cls }), 2500)
  }))
  console.log(`Mobile ralenti : LCP ${Math.round(lcp)} ms, CLS ${cls.toFixed(3)}`)
  expect(lcp).toBeGreaterThan(0)
  expect(lcp).toBeLessThan(2500)
  expect(cls).toBeLessThan(0.1)
  await context.close()
})

test('ordinateur : la 3D complète reste sous 3 Mo', async ({ browser }) => {
  test.setTimeout(90_000)
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto('/?qualite=fixe', { waitUntil: 'networkidle' })
  const read = await measure(page)
  await page.goto('/?qualite=complete')
  await expect(page.locator('.en-scene canvas')).toBeVisible({ timeout: 70_000 })
  // Les textures du jour arrivent après l'ouverture de la scène
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(3000)
  const { total, list } = read()
  console.log(`Ordinateur, 3D : ${Math.round(total)} Ko\n  ${list.slice(0, 20).join('\n  ')}`)
  expect(list.some(file => file.includes('lieu.bin'))).toBe(true)
  expect(total).toBeLessThan(LIMITS.desktop3D)
  await context.close()
})

test('Three.js, GSAP et Lenis n\'arrivent sur aucune autre page', async ({ page }) => {
  for (const path of ['/connexion', '/reserver', '/charte', '/signes-alerte', '/adresse-inconnue']) {
    await page.goto(path, { waitUntil: 'networkidle' })
    const scripts = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(name => name.endsWith('.js')))
    for (const script of scripts) expect(await (await page.request.get(script)).text(), `${path} : ${script}`).not.toMatch(/ScrollTrigger|WebGLRenderer/)
  }
})

test('les signes d\'alerte restent sous 60 Ko', async ({ page }) => {
  const read = await measure(page)
  await page.goto('/signes-alerte', { waitUntil: 'networkidle' })
  const { total, list } = read()
  console.log(`Signes d'alerte : ${Math.round(total)} Ko\n  ${list.join('\n  ')}`)
  expect(total).toBeLessThan(LIMITS.alert)
})

test('mobile : la page d\'un module reste sous 300 Ko avant la vidéo', async ({ browser }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await context.addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  const page = await context.newPage()
  const read = await measure(page)
  await page.goto('/espace/programme/preparer-l-apres', { waitUntil: 'networkidle' })
  const { total, list } = read()
  console.log(`Module : ${Math.round(total)} Ko\n  ${list.slice(0, 12).join('\n  ')}`)
  // Rien de la vidéo ni de l'audio ne part avant qu'elle le demande
  expect(list.filter(file => file.includes('/file?token'))).toEqual([])
  expect(total).toBeLessThan(LIMITS.module)
  await context.close()
})
