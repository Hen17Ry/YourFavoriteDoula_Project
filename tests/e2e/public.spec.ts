import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { PUBLIC_PAGES } from '../../shared/utils/public-pages'

/** Joué par Chromium, Firefox et WebKit : voir playwright.config.ts. */

for (const path of PUBLIC_PAGES) {
  test(`${path} s'affiche, sans erreur, débordement ni défaut d'accessibilité`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => message.type() === 'error' && errors.push(message.text()))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const response = await page.goto(path)

    expect(response?.status()).toBe(200)
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr-FR')
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    expect(await page.title()).toContain(fr.home.title)
    // L'adresse canonique et celle de l'image viennent de la configuration
    const site = new URL(page.url()).origin
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', site + path)
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${site}/partage.jpg`)
    expect((await page.locator('meta[name=description]').getAttribute('content'))!.length).toBeGreaterThan(50)

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    // Une marque de développement ne sort jamais en production
    await expect(page.locator('main')).not.toContainText(path === '/' || path === '/reserver' ? /À (VALIDER|COMPLÉTER)/ : /lorem/i)
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.map(violation => `${violation.id} : ${violation.nodes[0]?.html}`)).toEqual([])
    expect(errors).toEqual([])
  })
}

test('aucun lien mort, et les signes d\'alerte partent de chaque écran', async ({ page, request }) => {
  const seen = new Map<string, Set<string>>()
  for (const path of [...PUBLIC_PAGES, '/connexion', '/adresse-inconnue']) {
    await page.goto(path)
    const links = await page.locator('a[href]').evaluateAll(list => list.map(link => (link as HTMLAnchorElement).href))
    if (path !== '/signes-alerte') expect(links.some(link => new URL(link).pathname === '/signes-alerte'), path).toBe(true)
    for (const link of links) {
      const url = new URL(link)
      if (url.origin !== new URL(page.url()).origin) continue
      const hashes = seen.get(url.pathname) ?? new Set()
      if (url.hash) hashes.add(url.hash.slice(1))
      seen.set(url.pathname, hashes)
    }
  }
  for (const [path, hashes] of seen) {
    const response = await request.get(path)
    const html = await response.text()
    // Une adresse inconnue contient un lien d'évitement vers elle-même : elle n'est pas dans la liste
    if (path !== '/adresse-inconnue') expect(response.status(), path).toBe(200)
    for (const hash of hashes) expect(html, `${path}#${hash}`).toContain(`id="${hash}"`)
  }
  expect(seen.size).toBeGreaterThan(7)
})

test('page d\'accueil : le menu mobile s\'ouvre, se ferme avec Échap et mène à une section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const menu = page.getByRole('button', { name: fr.landing.header.menu })
  await expect(async () => {
    await menu.click()
    await expect(page.locator('dialog[open]')).toBeVisible({ timeout: 1000 })
  }).toPass()
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await menu.click()
  await page.locator('dialog[open]').getByRole('link', { name: fr.landing.header.doula }).click()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.locator('#doula')).toBeInViewport()
})

test('page d\'accueil : sans 3D, chaque image de secours se charge pendant le défilement', async ({ page }) => {
  await page.goto('/?qualite=fixe')
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < height; y += 700) {
    await page.evaluate(top => window.scrollTo(0, top), y)
    await page.waitForTimeout(60)
  }
  await expect.poll(() => page.locator('img').evaluateAll(list => (list as HTMLImageElement[])
    .filter(img => img.getClientRects().length && !(img.complete && img.naturalWidth)).map(img => img.currentSrc))).toEqual([])
  expect(await page.locator('main img').count()).toBeGreaterThan(8)
})

test('page d\'accueil : la 3D démarre et suit le défilement', async ({ page }) => {
  test.setTimeout(60_000)
  // Petite fenêtre : sans carte graphique, c'est le processeur qui calcule chaque image
  await page.setViewportSize({ width: 390, height: 600 })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/?qualite=legere')
  const gl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!gl, 'WebGL2 absent de ce navigateur sur cette machine')
  await expect(page.locator('.en-scene canvas')).toBeVisible({ timeout: 45_000 })
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000)
  expect(errors).toEqual([])
})

test.describe('signes d\'alerte', () => {
  const buttons = 'fieldset .number:visible'

  test('les numéros tiennent dans le premier écran d\'un petit téléphone, et suivent le pays', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto('/signes-alerte')
    // Sans correspondance avec le fuseau du test, les quatre numéros principaux sont là
    for (const [label, numbers] of [['France', ['15', '112', '114']], ['Belgique', ['112']], ['Suisse', ['144']], ['Québec', ['911', '811']]] as const) {
      await page.getByText(label, { exact: true }).locator('visible=true').first().click()
      await expect(page.locator(buttons).first()).toBeInViewport({ ratio: 1 })
      const shown = await page.locator(buttons).evaluateAll(list => list.map(link => link.querySelector('strong')!.textContent))
      for (const number of numbers) expect(shown, label).toContain(number)
    }
    expect(await page.locator(buttons).first().getAttribute('href')).toBe('tel:911')
    await page.getByText('Autre pays', { exact: true }).click()
    await expect(page.locator(buttons)).toHaveCount(0)
    await expect(page.locator('.panel.autre')).toBeVisible()
  })

  test('sans JavaScript, tout est lisible et le choix du pays marche', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    await page.goto('/signes-alerte')
    await expect(page.locator('.panel.all .number')).toHaveCount(4)
    await expect(page.locator('.panel.all .number').last()).toBeInViewport()
    await page.getByText('Suisse', { exact: true }).first().click()
    await expect(page.locator(buttons).first()).toBeVisible()
    await expect(page.locator('.panel.all')).toBeHidden()
    await context.close()
  })

  test('le fuseau horaire propose un pays, sans rien envoyer', async ({ browser }) => {
    for (const [timezoneId, id] of [['Europe/Brussels', 'be'], ['America/Toronto', 'qc'], ['Asia/Tokyo', '']] as const) {
      const context = await browser.newContext({ timezoneId })
      const page = await context.newPage()
      const requests: string[] = []
      page.on('request', request => requests.push(request.url()))
      await page.goto('/signes-alerte')
      await expect(page.locator('input[name=pays]:checked')).toHaveCount(id ? 1 : 0)
      if (id) await expect(page.locator(`#pays-${id}`)).toBeChecked()
      // La page, son style, le logo, la police et l'icône : ni script, ni appel d'API
      expect(requests.filter(url => /\.js|\/api\//.test(url))).toEqual([])
      expect(await page.evaluate(() => document.cookie + localStorage.length + sessionStorage.length)).toBe('00')
      await context.close()
    }
  })
})
