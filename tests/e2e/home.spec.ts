import { expect, test } from '@playwright/test'

test('/api/health répond 200 quand PostgreSQL et Redis fonctionnent', async ({ request }) => {
  const response = await request.get('/api/health')

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})
