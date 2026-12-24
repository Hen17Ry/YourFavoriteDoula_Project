import { mkdir } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { DEBUTS, DUREES, TOTAL } from '../../design/app/facade3d/decoupage'

const formats = [
  { nom: '390', width: 390, height: 844, qualite: 'legere' },
  { nom: '768', width: 768, height: 1024, qualite: 'legere' },
  { nom: '1440', width: 1440, height: 900, qualite: 'complete' },
]
const captures = 'design/captures'
const facade = '/dev/design/facade'

test.beforeAll(() => mkdir(captures, { recursive: true }))

async function ouvrir(page: Page, chemin: string) {
  await page.goto(chemin, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({ content: 'nuxt-devtools-frame { display: none !important }' })
}

async function ouvrirRecit(page: Page, qualite: string) {
  await ouvrir(page, `${facade}?qualite=${qualite}`)
  await expect(page.locator('.en-scene')).toBeAttached({ timeout: 60_000 })
  await page.waitForTimeout(1000)
}

/** Place la page à un moment du récit, compté en écrans. */
async function aller(page: Page, moment: number) {
  await page.evaluate(y => window.scrollTo({ top: y * innerHeight, behavior: 'instant' }), moment)
  await page.waitForTimeout(700)
}

function ecouter(page: Page) {
  const erreurs: string[] = []
  page.on('pageerror', e => erreurs.push(e.message))
  page.on('console', m => m.type() === 'error' && erreurs.push(m.text()))
  return erreurs
}

async function verifierAcces(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map(v => `${v.id} : ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([])
}

const largeurEnTrop = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

/** Relève à chaque image les textes visibles qui se touchent. */
function surveillerTextes(page: Page) {
  return page.evaluate(() => {
    const w = window as typeof window & { chocs: string[], images: number, arret?: boolean }
    w.chocs = []
    w.images = 0
    const relever = () => {
      const vus = [...document.querySelectorAll<HTMLElement>('.recit-texte')].flatMap((texte) => {
        if (Number(getComputedStyle(texte).opacity) < 0.05) return []
        return [...texte.querySelectorAll<HTMLElement>('[data-a]')]
          .filter(e => Number(getComputedStyle(e).opacity) > 0.05)
          .map(e => ({ texte: e.textContent!.trim(), r: e.getBoundingClientRect() }))
          .filter(({ r }) => r.bottom > 0 && r.top < innerHeight)
      })
      vus.forEach((a, i) => vus.slice(i + 1).forEach((b) => {
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (x > 1 && y > 1) w.chocs.push(`${a.texte} / ${b.texte}`)
      }))
      w.images++
      if (!w.arret) requestAnimationFrame(relever)
    }
    relever()
  })
}

for (const { nom, qualite, ...taille } of formats) {
  test(`récit en ${nom} px : début, milieu et fin de chaque scène`, async ({ page }) => {
    const erreurs = ecouter(page)
    await page.setViewportSize(taille)
    await ouvrirRecit(page, qualite)
    for (const [i, duree] of DUREES.entries()) {
      for (const [n, part] of [0.04, 0.5, 0.96].entries()) {
        // Le texte s'efface pendant le dernier écran d'une scène : la fin se regarde juste avant
        await aller(page, Math.min(TOTAL, DEBUTS[i]! + (duree - (n === 2 && i < 6 ? 0.55 : 0)) * part))
        await page.screenshot({ path: `${captures}/scene${i + 1}-${n + 1}-${nom}.jpg`, quality: 88 })
      }
    }
    expect(await largeurEnTrop(page)).toBeLessThanOrEqual(0)
    expect(erreurs).toEqual([])
  })

  test(`connexion et espace en ${nom} px`, async ({ page }) => {
    const erreurs = ecouter(page)
    await page.setViewportSize(taille)
    for (const ecran of ['connexion', 'espace']) {
      await ouvrir(page, `${facade}/${ecran}`)
      await page.screenshot({ path: `${captures}/${ecran}-${nom}.png` })
      await verifierAcces(page)
      expect(await largeurEnTrop(page)).toBeLessThanOrEqual(0)
    }
    expect(erreurs).toEqual([])
  })
}

for (const { nom, width, height, qualite } of [formats[0]!, formats[2]!]) {
  test(`défilement lent, très rapide et en arrière en ${nom} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await ouvrirRecit(page, qualite)
    await surveillerTextes(page)
    const rouler = async (pas: number, attente: number, limite = 2000) => {
      for (let i = 0; i < limite; i++) {
        const y = await page.evaluate(() => scrollY)
        const fin = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)
        if (pas > 0 ? y >= fin - 2 : y <= 0) return
        await page.mouse.wheel(0, pas)
        await page.waitForTimeout(attente)
      }
      throw new Error('Le défilement est bloqué')
    }
    await rouler(height / 9, 40)
    await rouler(-height * 3, 60)
    await rouler(height * 4, 30)
    await rouler(-height / 2, 40)
    await page.waitForTimeout(1200)
    const { chocs, images } = await page.evaluate(() => {
      const w = window as typeof window & { chocs: string[], images: number, arret?: boolean }
      w.arret = true
      return { chocs: [...new Set(w.chocs)], images: w.images }
    })
    expect(images).toBeGreaterThan(100)
    expect(chocs).toEqual([])
    // Revenu en haut, le récit est exactement à son début
    await expect(page.locator('.scene-nuit [data-a]').last()).toHaveCSS('opacity', '1')
    await expect(page.locator('.scene-rideau [data-a]').first()).toHaveCSS('opacity', '0')
  })
}

test('texte et image arrivent du serveur, sans JavaScript', async ({ browser }) => {
  const contexte = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })
  const page = await contexte.newPage()
  await page.goto(facade)
  await expect(page.locator('.recit-scene')).toHaveCount(DUREES.length)
  for (const phrase of await page.locator('.recit-texte [data-a]').all()) await expect(phrase).toHaveCSS('opacity', '1')
  await expect(page.locator('.plateau')).toBeHidden()
  await page.screenshot({ path: `${captures}/sans-javascript-390.jpg`, fullPage: true, quality: 80 })
  await contexte.close()
})

test('mouvement réduit : images fixes, aucun téléchargement de la 3D', async ({ browser }) => {
  const contexte = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })
  const page = await contexte.newPage()
  const fichiers: string[] = []
  page.on('request', r => fichiers.push(r.url()))
  await ouvrir(page, facade)
  await page.waitForTimeout(2500)
  await expect(page.locator('main')).toHaveAttribute('data-qualite', 'fixe')
  expect(fichiers.filter(f => /lieu\.bin|three|lenis|gsap/.test(f))).toEqual([])
  await verifierAcces(page)
  await contexte.close()
})

test('économie de données : images fixes, aucun téléchargement de la 3D', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
  const fichiers: string[] = []
  page.on('request', r => fichiers.push(r.url()))
  await ouvrir(page, facade)
  await expect(page.locator('main')).toHaveAttribute('data-qualite', 'fixe')
  await page.waitForTimeout(2500)
  expect(fichiers.filter(f => /lieu\.bin|three|lenis|gsap/.test(f))).toEqual([])
})

test('sans WebGL, ou si un fichier 3D manque, les images fixes restent', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await ouvrir(page, facade)
  await expect(page.locator('main')).toHaveAttribute('data-qualite', 'fixe')

  const autre = await page.context().newPage()
  await autre.route('**/facade/lieu.bin', r => r.abort())
  await ouvrir(autre, `${facade}?qualite=complete`)
  await expect(autre.locator('main')).toHaveAttribute('data-qualite', 'fixe', { timeout: 30_000 })
  await expect(autre.locator('.recit-scene img').first()).toBeVisible()
})

test('la 3D se charge sur le récit seulement, et disparaît en le quittant', async ({ page }) => {
  const fichiers: string[] = []
  page.on('request', r => fichiers.push(r.url()))
  for (const chemin of ['/', '/dev/design', `${facade}/connexion`, `${facade}/espace`]) await ouvrir(page, chemin)
  expect(fichiers.filter(f => /lieu\.bin|\/three|lenis|gsap/.test(f))).toEqual([])

  await ouvrirRecit(page, 'legere')
  const perdu = await page.evaluate(() => {
    const w = window as typeof window & { toile?: HTMLCanvasElement }
    w.toile = document.querySelector('canvas')!
    return w.toile.getContext('webgl2')!.isContextLost()
  })
  expect(perdu).toBe(false)
  await page.getByRole('link', { name: 'Se connecter' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Te revoilà' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as typeof window & { toile: HTMLCanvasElement }).toile.getContext('webgl2')!.isContextLost())).toBe(true)
})

test('clavier, zones tactiles et recherche dans la page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const chemin of [`${facade}?qualite=legere`, `${facade}/connexion`, `${facade}/espace`]) {
    await ouvrir(page, chemin)
    const total = await page.locator('.dev-design :is(a, button, input)').count()
    const atteints = new Set<string>()
    for (let i = 0; i < total; i++) {
      await page.keyboard.press('Tab')
      const focus = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement
        const { width, height } = e.getBoundingClientRect()
        return { html: e.outerHTML, contour: getComputedStyle(e).outlineStyle, width, height, maquette: !!e.closest('.mock') }
      })
      expect(focus.contour, focus.html).not.toBe('none')
      if (!focus.maquette) expect(Math.min(focus.width, focus.height), focus.html).toBeGreaterThanOrEqual(44)
      atteints.add(focus.html)
    }
    expect(atteints.size, chemin).toBe(total)
  }

  // Les touches font défiler le récit, et la recherche du navigateur trouve une phrase lointaine
  await ouvrirRecit(page, 'legere')
  await page.keyboard.press('PageDown')
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300)
  expect(await page.evaluate(() => (window as typeof window & { find: (t: string) => boolean }).find('éveillées'))).toBe(true)
  await expect.poll(() => page.evaluate(() => scrollY / innerHeight)).toBeGreaterThan(DEBUTS[4]! - 1)
})
