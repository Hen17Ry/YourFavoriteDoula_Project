import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

/** Capture, contraste, zones tactiles et largeur, pour chaque état. */
export async function checkScreen(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  // Une seule série de captures : celles de Chromium. Les contrôles, eux, passent dans chaque navigateur.
  if (page.context().browser()?.browserType().name() === 'chromium') await page.screenshot({ path: `${name}-${page.viewportSize()!.width}.png`, fullPage: true })
  const broken = await page.evaluate(() => [...document.images].filter(image => image.complete && image.currentSrc && !image.naturalWidth).map(image => image.currentSrc))
  expect(broken, `${name} : images absentes`).toEqual([])
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map(v => `${v.id} : ${v.nodes.map(n => n.target.join(' ')).join(', ')}`), name).toEqual([])
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a, button, select, summary, label.check, label:has(> input[type=radio]), input:not([type=checkbox], [tabindex="-1"])')]
    // Une image de téléphone dessinée sur l'accueil : rien ne s'y touche
    .filter(e => !e.closest('[inert], [aria-hidden=true]'))
    // Un champ caché se touche par son étiquette : c'est elle qui est mesurée, la plus grande s'il y en a deux
    .map(e => e instanceof HTMLInputElement && e.labels?.[0] && e.getBoundingClientRect().height < 24 && getComputedStyle(e).position === 'absolute' ? [...e.labels].sort((a, b) => b.offsetHeight - a.offsetHeight)[0]! : e)
    // Un bouton rond se touche par toute son étiquette
    .filter(e => !e.matches('label > input[type=radio]') && e.checkVisibility() && e.getBoundingClientRect().height < 44).map(e => e.outerHTML.slice(0, 120)))
  expect(small, name).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
}
