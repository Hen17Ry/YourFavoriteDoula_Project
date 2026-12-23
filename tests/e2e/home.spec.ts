import { expect, test } from '@playwright/test'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }

test('la page d\'accueil s\'affiche en français, sans erreur ni défilement horizontal', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto('/')

  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-FR')
  await expect(page).toHaveTitle(fr.home.title)
  await expect(page.getByRole('main')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible()
  await expect(page.getByText(fr.home.promise)).toBeVisible()

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  expect(errors).toEqual([])
})

test('/api/health répond 200 quand PostgreSQL et Redis fonctionnent', async ({ request }) => {
  const response = await request.get('/api/health')

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})
