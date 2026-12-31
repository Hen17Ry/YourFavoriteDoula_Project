import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../texts'
import { MODULE_SLUGS } from '../../shared/utils/program'
import type { ModuleSlug } from '../../shared/utils/program'
import { db, ensureModules, giveProgram } from '../db/factories'
import type { Client } from './client'
import { BASE, loginDoula, loginMother } from './client'
import { checkScreen, openMenu } from './screen'
import { expect, test } from './test'

const captures = 'design/captures/programme'
test.use({ timezoneId: 'Europe/Paris', colorScheme: 'light' })
test.describe.configure({ mode: 'parallel', timeout: 180_000 })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const p = fr.program, player = p.player
const DAY = 86_400_000
const inDays = (days: number) => new Date(Date.now() + days * DAY)
async function check(page: Page, name: string) {
  // Les images du bas se chargent à la demande : la capture de toute la page les attend
  await page.evaluate(() => Promise.all([...document.images].map((image) => {
    image.loading = 'eager'
    return image.decode().catch(() => {})
  })))
  await checkScreen(page, `${captures}/${name}`)
  const size = page.viewportSize()!
  if (size.width < 1440) return
  await page.setViewportSize({ width: 768, height: 1024 })
  await checkScreen(page, `${captures}/${name}`)
  await page.setViewportSize(size)
}
const listen = (page: Page) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/status of 40[139]|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(message.text()) && errors.push(message.text()))
  return errors
}
const enter = async (page: Page, client: Client, path: string) => {
  await page.context().clearCookies()
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(path, { waitUntil: 'networkidle' })
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const today = (page: Page) => page.locator('.day')
const pathOf = (slug: ModuleSlug) => `/espace/programme/${slug}`
const readRow = (userId: string, slug: ModuleSlug) => db.moduleProgress.findFirst({ where: { userId, module: { slug } } })
const getTime = (page: Page, kind: 'video' | 'audio') => page.locator(kind).evaluate((element: HTMLMediaElement) => element.currentTime)

/** Lit jusqu'à une seconde donnée, sans jamais avoir démarré tout seul. */
async function playUntil(page: Page, kind: 'video' | 'audio', seconds: number) {
  const box = page.locator(`.player.${kind}`)
  await box.getByRole('button', { name: player.play }).click()
  await expect.poll(() => getTime(page, kind), { timeout: 20_000 }).toBeGreaterThan(seconds)
}

test('un module entier : regarder, écouter, lire, finir et rouvrir', async ({ page, browserName }) => {
  const errors = listen(page)
  const { client, user } = await loginMother()
  await giveProgram(user.id)
  await enter(page, client, '/espace')
  await expect(today(page).getByRole('heading')).toHaveText('Préparer l\'après')
  await check(page, '01-accueil-pas-commence')
  await today(page).getByRole('link', { name: p.start }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Préparer l\'après')
  await expect(page.getByText(p.draft)).toBeVisible()
  await page.waitForLoadState('networkidle')

  // Regarder. Rien ne part tout seul.
  await expect(page.locator('video')).toHaveJSProperty('paused', true)
  expect(await page.locator('video').getAttribute('autoplay')).toBeNull()
  await check(page, '10-module-regarder')
  await playUntil(page, 'video', 2)
  const height = await page.locator('video').evaluate((video: HTMLVideoElement) => video.videoHeight)
  expect(height).toBe(page.viewportSize()!.width < 1024 ? 360 : 720)
  expect(await page.locator('video').evaluate((video: HTMLVideoElement) => [...video.textTracks].map(({ mode }) => mode))).toEqual(['showing'])
  const mark = page.locator('.mark')
  await expect(mark).toHaveText(/^[0-9A-F]{4}\s[0-9A-F]{4}$/)
  await page.getByLabel(player.rate).first().selectOption('1.5')
  expect(await page.locator('video').evaluate((video: HTMLVideoElement) => video.playbackRate)).toBe(1.5)
  // Changer de qualité garde l'endroit
  const before = await getTime(page, 'video')
  await page.getByLabel(player.quality).selectOption(height === 360 ? '720' : '360')
  await expect.poll(() => page.locator('video').evaluate((video: HTMLVideoElement) => video.videoHeight)).toBe(height === 360 ? 720 : 360)
  await expect.poll(() => getTime(page, 'video')).toBeGreaterThanOrEqual(Math.floor(before))
  await button(page, player.full).click()
  await expect(mark).toBeVisible()
  await expect(page.locator('.player.full')).toBeVisible()
  // L'image ne passe ni sur les commandes, ni hors de l'écran
  await expect.poll(async () => {
    const [image, controls] = [await page.locator('video').boundingBox(), await page.locator('.player.full .controls').boundingBox()]
    return image!.y + image!.height <= controls!.y + 1 && controls!.y + controls!.height <= page.viewportSize()!.height + 1
  }).toBe(true)
  if (browserName === 'chromium') await page.screenshot({ path: `${captures}/11-plein-ecran-${page.viewportSize()!.width}.png` })
  await button(page, player.small).click()
  await expect(page.locator('.player.full')).toHaveCount(0)
  await button(page, player.pause).click()
  await expect.poll(async () => (await readRow(user.id, 'preparer-l-apres'))?.videoPositionSeconds ?? 0).toBeGreaterThanOrEqual(2)
  await page.getByText(p.transcript.video).click()
  await expect(page.getByText('Trois fenêtres s\'allument').first()).toBeVisible()

  // Écouter, avec un titre neutre sur l'écran verrouillé
  await page.getByText(p.formats.audio, { exact: true }).click()
  await expect(page.locator('.player.video')).toBeHidden()
  await playUntil(page, 'audio', 2)
  const shown = await page.evaluate(() => navigator.mediaSession?.metadata?.title)
  expect(shown).toBe('Écoute 1')
  await page.locator('.player.audio').getByRole('button', { name: player.pause }).click()
  await check(page, '12-module-ecouter')

  // Lire, partie après partie
  await page.getByText(p.formats.text, { exact: true }).click()
  await expect(page.locator('.part[open]')).toHaveCount(1)
  await check(page, '13-module-lire')
  await page.locator('.part[open]').getByRole('button', { name: p.nextPart }).click()
  await expect(page.locator('.part[open] h2')).toHaveText('À VALIDER : deuxième partie')
  await expect(page.locator('.part[open] summary')).toBeFocused()
  await expect.poll(async () => (await readRow(user.id, 'preparer-l-apres'))?.textPart).toBe(1)
  const sheet = page.waitForEvent('download')
  await page.getByRole('link', { name: p.sheet }).click()
  expect((await sheet).suggestedFilename()).toMatch(/^fiche-1/)

  await button(page, p.finish).click()
  await expect(page.getByText(p.isDone)).toBeVisible()
  await check(page, '14-module-termine')
  await button(page, p.reopen).click()
  await expect(button(page, p.finish)).toBeVisible()
  expect((await readRow(user.id, 'preparer-l-apres'))?.completedAt).toBeNull()

  // De retour à l'accueil : reprendre, là où elle s'était arrêtée
  await page.getByRole('link', { name: p.backList }).first().click()
  await expect(page.locator('.steps a.step')).toHaveCount(6)
  await page.waitForLoadState('networkidle')
  await check(page, '17-programme')
  await page.goto('/espace', { waitUntil: 'networkidle' })
  await expect(today(page).getByRole('link', { name: p.resume })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await check(page, '02-accueil-en-cours')
  await today(page).getByRole('link', { name: p.resume }).click()
  await expect(page.locator('.part[open] h2')).toHaveText('À VALIDER : deuxième partie')
  expect(errors).toEqual([])
})

test('l\'accueil dans tous ses états, sans jamais parler de retard', async ({ page }) => {
  const errors = listen(page)
  const see = async (name: string, title: string, prepare: (userId: string) => Promise<unknown>) => {
    const { client, user } = await loginMother()
    await prepare(user.id)
    await enter(page, client, '/espace')
    await expect(today(page).getByRole('heading')).toHaveText(title)
    // Une seule action principale, dans tous les cas
    await expect(today(page).locator('.btn:not(.line)')).toHaveCount(1)
    expect(await page.locator('main').innerText()).not.toMatch(/en retard|\d+ ?%|série|manqué|\d ?\/ ?6|\d sur 6/i)
    await check(page, name)
  }
  const finish = async (userId: string, slugs: ModuleSlug[]) => {
    const ids = await ensureModules()
    await db.moduleProgress.createMany({ data: slugs.map(slug => ({ userId, moduleId: ids.get(slug)!, completedAt: new Date(), textPartAt: inDays(-1) })) })
  }
  await see('03-accueil-bientot', p.now.waitingTitle, id => giveProgram(id, { type: 'GROUP', firstSession: inDays(9) }))
  await see('04-accueil-pause', p.now.restTitle, async (id) => {
    await giveProgram(id, { type: 'GROUP', firstSession: inDays(-6) })
    await finish(id, ['preparer-l-apres', 'le-corps-qui-recupere'])
  })
  await see('05-accueil-termine', p.now.doneTitle, async (id) => {
    await giveProgram(id)
    await finish(id, MODULE_SLUGS)
  })
  await see('06-accueil-suspendu', p.now.suspendedTitle, id => giveProgram(id, { type: 'GROUP', firstSession: inDays(-6), status: 'SUSPENDED' }))
  await see('07-accueil-expire', fr.mother.state.ended.title, id => giveProgram(id, { endsAt: inDays(-2), startsAt: inDays(-100) }))
  await see('08-accueil-sans-offre', fr.mother.state.free.title, () => ensureModules())
  await see('09-accueil-groupe', 'Le corps qui récupère', id => giveProgram(id, { type: 'GROUP', firstSession: inDays(-6) }))
  await expect(page.getByRole('heading', { name: fr.mother.week })).toBeVisible()
  await expect(page.locator('.rows').first()).toContainText('Séance avec Awa')
  await page.goto('/espace/programme', { waitUntil: 'networkidle' })
  // Une pièce fermée ne mène nulle part, et dit quand elle ouvre
  await expect(page.locator('.steps a.step')).toHaveCount(2)
  await expect(page.locator('.steps .shut').filter({ hasText: /Ouvre \S+ \d+/ })).toHaveCount(4)
  await page.goto(pathOf('nourrir-bebe'), { waitUntil: 'networkidle' })
  await expect(page.locator('.lead')).toContainText('Cette étape ouvre')
  await check(page, '15-module-ferme')
  expect(errors).toEqual([])
})

test('la nuit : l\'interrupteur, le réglage du téléphone, et aucun éclair blanc', async ({ page }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id, { type: 'GROUP', firstSession: inDays(-6) })
  await enter(page, client, '/espace')
  await openMenu(page)
  await button(page, p.night).click()
  await expect(page.locator('.shell')).toHaveClass(/light-night/)
  await check(page, '20-nuit-accueil')
  await page.goto(pathOf('le-corps-qui-recupere'), { waitUntil: 'networkidle' })
  await expect(page.locator('.shell')).toHaveClass(/light-night/)
  await check(page, '21-nuit-regarder')
  await page.getByText(p.formats.text, { exact: true }).click()
  await check(page, '22-nuit-lire')
  // Le serveur connaît le choix : la page arrive déjà sombre
  expect(await (await page.request.get(pathOf('le-corps-qui-recupere'))).text()).toContain('light-night')
  await openMenu(page)
  await button(page, p.night).click()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('.shell')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await page.context().clearCookies({ name: '__Host-light' })
  await page.goto('/espace', { waitUntil: 'networkidle' })
  await expect(page.locator('.shell')).toHaveCSS('background-color', 'rgb(43, 34, 56)')
})

test('au clavier, du premier au dernier geste', async ({ page, browserName }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id)
  await enter(page, client, pathOf('preparer-l-apres'))
  const video = page.locator('.player.video')
  await video.getByRole('button', { name: player.play }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => getTime(page, 'video'), { timeout: 20_000 }).toBeGreaterThan(0.5)
  await page.keyboard.press('Space')
  await expect(page.locator('video')).toHaveJSProperty('paused', true)
  // Safari ne donne le focus aux boutons qu'avec un réglage : la barre, elle, marche partout
  const seek = video.getByRole('slider')
  await seek.focus()
  const from = Number(await seek.inputValue())
  await page.keyboard.press('ArrowRight')
  await expect(seek).toHaveAttribute('aria-valuetext', `0 min ${from + 1} s`)
  await page.locator('#format-video').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#format-audio')).toBeChecked()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.panel-text')).toBeVisible()
  await page.locator('.part').nth(2).locator('summary').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.part').nth(2)).toHaveAttribute('open', '')
  await expect(page.locator('.part[open]')).toHaveCount(1)
  if (browserName !== 'webkit') {
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.className)).toContain('btn')
  }
  await button(page, p.finish).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText(p.markedDone)).toBeVisible()
})

test('l\'adresse de la vidéo arrive bien après l\'appui : la lecture démarre quand même', async ({ page }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id)
  // Serveur chargé ou réseau lent. Safari n'accepte une lecture que peu après l'appui
  await page.route('**/api/program/media*', async (route) => {
    await new Promise(resolve => setTimeout(resolve, 6000))
    await route.continue()
  })
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(pathOf('preparer-l-apres'), { waitUntil: 'load' })
  await page.waitForFunction(() => '__vue_app__' in document.querySelector('#__nuxt')!)
  await page.locator('.player.video').getByRole('button', { name: player.play }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => getTime(page, 'video'), { timeout: 20_000 }).toBeGreaterThan(0.5)
})

test('un autre appareil reprend au même endroit, et le plus récent l\'emporte', async ({ page, browser }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id)
  await enter(page, client, pathOf('nourrir-bebe'))
  await playUntil(page, 'video', 3)
  await button(page, player.pause).click()
  await expect.poll(async () => (await readRow(user.id, 'nourrir-bebe'))?.videoPositionSeconds ?? 0).toBeGreaterThanOrEqual(3)
  const first = (await readRow(user.id, 'nourrir-bebe'))!.videoPositionSeconds

  const context = await browser.newContext({ ignoreHTTPSErrors: true, baseURL: BASE })
  const other = await context.newPage()
  await enter(other, client, pathOf('nourrir-bebe'))
  await expect(other.locator('.player.video').getByRole('slider')).toHaveValue(String(first))
  await other.locator('.player.video').getByRole('button', { name: player.forward }).click()
  await expect.poll(async () => (await readRow(user.id, 'nourrir-bebe'))?.videoPositionSeconds).toBe(first + 10)
  // Une vieille position, retenue par le premier appareil, arrive après : elle est ignorée
  expect((await client.send('PUT', '/api/mother/program/progress', { slug: 'nourrir-bebe', kind: 'video', position: 1, age: 60_000 })).status).toBe(200)
  expect((await readRow(user.id, 'nourrir-bebe'))?.videoPositionSeconds).toBe(first + 10)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('.player.video').getByRole('slider')).toHaveValue(String(first + 10))
  await playUntil(page, 'video', first + 10)
  await context.close()
})

test('connexion coupée : ni la page, ni la place ne se perdent', async ({ page }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id)
  await enter(page, client, pathOf('preparer-l-apres'))
  await page.getByText(p.formats.text, { exact: true }).click()
  await expect.poll(async () => (await readRow(user.id, 'preparer-l-apres'))?.textPart).toBe(0)
  await page.context().setOffline(true)
  await page.locator('.part').nth(2).locator('summary').click()
  await expect(page.getByText('Dernier exemple.')).toBeVisible()
  // Un lien ne casse pas la page
  await page.getByRole('link', { name: p.backList }).first().click()
  await expect(page.getByText(p.stuck)).toBeVisible()
  await expect(page.getByText('Dernier exemple.')).toBeVisible()
  expect((await readRow(user.id, 'preparer-l-apres'))?.textPart).toBe(0)
  await page.context().setOffline(false)
  await expect.poll(async () => (await readRow(user.id, 'preparer-l-apres'))?.textPart).toBe(2)
  await expect(page.getByText(p.stuck)).toBeHidden()
})

test('accès coupé pendant la lecture : elle s\'arrête, et la page dit pourquoi', async ({ page }) => {
  const { client, user } = await loginMother()
  const { enrollment } = await giveProgram(user.id)
  await enter(page, client, pathOf('preparer-l-apres'))
  await db.enrollment.update({ where: { id: enrollment.id }, data: { status: 'SUSPENDED' } })
  await button(page, player.play).click()
  await expect(page.locator('.player.video').getByText(player.closed)).toBeVisible({ timeout: 20_000 })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('.lead')).toHaveText(p.locked.suspended)
  await expect(page.locator('video')).toHaveCount(0)
  await check(page, '16-module-suspendu')
})

test('sans JavaScript, tout le texte se lit et la fiche se télécharge', async ({ browser }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id)
  const context = await browser.newContext({ ignoreHTTPSErrors: true, baseURL: BASE, javaScriptEnabled: false })
  const page = await context.newPage()
  await context.addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(pathOf('preparer-l-apres'))
  await expect(page.getByText(player.needsScript).first()).toBeVisible()
  await page.getByText(p.transcript.video).click()
  await expect(page.getByText('Trois fenêtres s\'allument').first()).toBeVisible()
  await page.getByText(p.formats.text, { exact: true }).click()
  for (const [index, text] of ['Ce texte est un exemple.', 'Ici aussi, le texte est un exemple.', 'Dernier exemple.'].entries()) {
    if (index) await page.locator('.part').nth(index).locator('summary').click()
    await expect(page.getByText(text)).toBeVisible()
  }
  await expect(page.getByRole('link', { name: p.sheet })).toHaveAttribute('href', '/api/program/sheet?slug=preparer-l-apres')
  await context.close()
})

test('la doula et l\'administrateur lisent tout, sans rien savoir d\'une mère', async ({ page }) => {
  const errors = listen(page)
  const doula = await loginDoula(), admin = await loginDoula('ADMIN'), { user } = await loginMother()
  const { cohort } = await giveProgram(user.id, { type: 'GROUP', firstSession: inDays(-6), doulaId: doula.user.id })
  await enter(page, doula.client, '/doula/programme')
  await expect(page.locator('.steps a.step')).toHaveCount(6)
  await check(page, '30-doula-programme')
  await page.goto('/doula/programme/place-du-partenaire', { waitUntil: 'networkidle' })
  await playUntil(page, 'video', 1)
  await expect(button(page, p.finish)).toHaveCount(0)
  await check(page, '31-doula-module')
  await page.goto(`/doula/groupes/${cohort!.id}`, { waitUntil: 'networkidle' })
  await expect(page.getByText(p.openForGroup, { exact: true })).toHaveCount(2)
  await expect(page.getByText(p.private)).toBeVisible()
  await check(page, '32-doula-groupe')
  expect(await db.moduleProgress.count({ where: { userId: doula.user.id } })).toBe(0)

  await enter(page, admin.client, '/admin/programme')
  await expect(page.getByRole('heading', { name: p.totals.title })).toBeVisible()
  await check(page, '33-admin-programme')
  await page.goto('/admin/reglages', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: `${fr.account.edit} : ${fr.admin.settings.lead}` }).click()
  await check(page, '34-admin-delai')
  expect(errors).toEqual([])
})
