import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const directions = ['facade', 'creux', 'fil']
const sizes = [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]
const captures = 'design/captures'

async function open(page: Page, path: string) {
  await page.goto(`/dev/design/${path}`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
}

/** Défile jusqu'à une part du récit, entre 0 et 1, et attend la fin de l'animation. */
async function scrollStory(page: Page, progress: number) {
  await page.evaluate((value) => {
    const story = document.querySelector<HTMLElement>('.story')!
    window.scrollTo(0, story.offsetTop + (story.offsetHeight - window.innerHeight) * value)
  }, progress)
  await page.waitForTimeout(900)
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map(v => `${v.id} : ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([])
}

for (const direction of directions) {
  for (const size of sizes) {
    test(`${direction} en ${size.width} px : captures, contraste et largeur`, async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => message.type() === 'error' && errors.push(message.text()))
      await page.setViewportSize(size)

      for (const [name, path] of [['connexion', `${direction}/connexion`], ['espace', `${direction}/espace`]] as const) {
        await open(page, path)
        await page.screenshot({ path: `${captures}/${direction}-${name}-${size.width}.png` })
        await expectAccessible(page)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      }

      await open(page, direction)
      for (const [name, progress] of [['scene1', 0], ['transition', 0.45], ['scene2', 1]] as const) {
        await scrollStory(page, progress)
        await page.screenshot({ path: `${captures}/${direction}-${name}-${size.width}.png` })
        if (name === 'transition') continue
        // Le bouton, toujours visible, ne doit jamais cacher le texte.
        const text = (await page.locator(name === 'scene1' ? '.scene-1' : '.scene-2').boundingBox())!
        const book = (await page.locator('.book').boundingBox())!
        expect(text.y >= 0 && text.y + text.height <= book.y, `${name} : texte caché`).toBe(true)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      expect(errors).toEqual([])
    })
  }

  test(`${direction} : le récit suit le défilement et s'efface en quittant la page`, async ({ page }) => {
    await open(page, direction)
    const opacity = (scene: string) => page.locator(scene).evaluate(element => Number(getComputedStyle(element).opacity))
    await scrollStory(page, 0)
    expect([await opacity('.scene-1'), await opacity('.scene-2')]).toEqual([1, 0])
    await scrollStory(page, 1)
    expect([await opacity('.scene-1'), await opacity('.scene-2')]).toEqual([0, 1])
    await scrollStory(page, 0)
    expect([await opacity('.scene-1'), await opacity('.scene-2')]).toEqual([1, 0])

    await page.getByRole('link', { name: 'Se connecter' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Te revoilà' })).toBeVisible()
    expect(await page.locator('.story').count()).toBe(0)
  })

  for (const calm of ['reducedMotion', 'noScript'] as const) {
    test(`${direction} : tout est lisible avec ${calm}`, async ({ browser }) => {
      const context = await browser.newContext(calm === 'noScript'
        ? { javaScriptEnabled: false, viewport: sizes[0] }
        : { reducedMotion: 'reduce', viewport: sizes[0] })
      const page = await context.newPage()
      await page.goto(`/dev/design/${direction}`)
      for (const scene of ['.scene-1', '.scene-2']) {
        await expect(page.locator(scene)).toHaveCSS('opacity', '1')
        await expect(page.locator(scene)).toHaveCSS('position', 'relative')
      }
      if (calm === 'reducedMotion') {
        await expectAccessible(page)
        await page.screenshot({ path: `${captures}/${direction}-calme-390.png`, fullPage: true })
      }
      await context.close()
    })
  }

  test(`${direction} : clavier et taille des zones tactiles`, async ({ page }) => {
    await page.setViewportSize(sizes[0]!)
    for (const path of [direction, `${direction}/connexion`, `${direction}/espace`]) {
      await open(page, path)
      const count = await page.locator('.dev-design :is(a, button, input)').count()
      const reached = new Set<string>()
      for (let i = 0; i < count; i++) {
        await page.keyboard.press('Tab')
        const focus = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement
          const { width, height } = element.getBoundingClientRect()
          return { html: element.outerHTML, outline: getComputedStyle(element).outlineStyle, width, height, mock: !!element.closest('.mock') }
        })
        expect(focus.outline, focus.html).not.toBe('none')
        if (!focus.mock) expect(Math.min(focus.width, focus.height), focus.html).toBeGreaterThanOrEqual(44)
        reached.add(focus.html)
      }
      expect(reached.size, path).toBe(count)
    }
  })
}
