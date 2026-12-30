import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import names from '../../i18n/pages/contenus.fr.json' with { type: 'json' }
import text from '../../i18n/pages/editeur.fr.json' with { type: 'json' }
import fr from '../texts'
import { db } from '../db/factories'
import { age, forgetLastTotp, loginDoula, loginReviewer, totpNow } from './client'
import { enterAs, flatPhoto, publishAll, save, writeArticle, writeProfile } from './contents'
import { checkScreen, openMenu } from './screen'
import { expect, test } from './test'

const captures = 'design/captures/contenus'
test.use({ timezoneId: 'Europe/Paris' })
test.beforeAll(() => mkdir(captures, { recursive: true }))
test.describe.configure({ timeout: 120_000 })

const field = (name: keyof typeof names.fields) => (names.fields[name] as { label: string }).label
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => expect(page.locator('.saved')).toHaveText(/^Enregistré à/)
/** Une page à soi, avec ses erreurs. Les refus voulus par un test n'en sont pas. */
function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/status of 40[0139]|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(message.text()) && errors.push(message.text()))
  return errors
}
/** Une section, ses images chargées, sans l'en-tête fixe qui la traverserait. */
async function shoot(page: Page, section: string, name: string) {
  const area = page.locator(section)
  for (const image of await area.locator('img').all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
  }
  // Comme checkScreen : l'image vient de Chromium, les contrôles passent partout
  if (page.context().browser()?.browserType().name() !== 'chromium') return
  // Sans l'option « style » de Playwright : la CSP la refuserait, à raison
  const hide = (value: string) => page.evaluate(value => document.querySelectorAll<HTMLElement>('header, a[href="#contenu"]').forEach(node => node.style.setProperty('visibility', value)), value)
  await hide('hidden')
  await area.screenshot({ path: `${captures}/${name}-${page.viewportSize()!.width}.png` })
  await hide('')
}
const go = (page: Page, path: string) => page.goto(path, { waitUntil: 'networkidle' })

test('un article, de la première ligne à la mise en ligne, puis une virgule', async ({ page, browser, baseURL }) => {
  const errors = watchErrors(page), admin = await loginDoula('ADMIN'), reviewer = await loginReviewer(), title = `Un essai ${admin.user.id.slice(-6)}`
  await enterAs(page, admin.client)
  await go(page, '/admin/contenus')
  await check(page, '01-contenus')
  await page.locator('main a[href="/admin/contenus?sorte=ARTICLE"]').click()
  await expect(page.getByLabel(text.list.newTitle)).toBeVisible()
  await button(page, text.list.newSubmit).click()
  await expect(page.getByText(text.list.newError)).toBeVisible()
  await page.getByLabel(text.list.newTitle).fill(title)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await check(page, '02-article-vide')

  // Ce qui manque est dit, avec un lien vers chaque champ
  await page.locator('aside').getByRole('link', { name: field('excerpt') }).click()
  await page.getByLabel(field('excerpt')).fill('Un article écrit pour les tests, sans aucun conseil de santé.')
  await page.getByLabel(field('author')).fill('Awa')
  // L'éditeur au clavier : Entrée ouvre un paragraphe, un texte collé se range tout seul
  const blocks = page.getByRole('group', { name: field('body') })
  await blocks.getByRole('button', { name: text.blocks.names.title, exact: true }).press('Enter')
  await page.keyboard.type('Une partie')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Une phrase de test.')
  await blocks.getByRole('button', { name: text.blocks.names.link, exact: true }).press('Enter')
  await page.keyboard.type('Un lien')
  const address = blocks.getByLabel(text.blocks.linkHref)
  await address.fill('javascript:alert(1)')
  await expect(blocks.getByText(text.blocks.linkBad)).toBeVisible()
  await expect(page.locator('.saved')).toHaveText(text.saved.invalid.replace('{field}', field('body')))
  await address.fill('https://www.sante.fr/')
  await saved(page)
  await page.locator('#champ-image').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<html>pas une image</html>'.padEnd(200)) })
  await expect(page.getByText(text.files.errors.type)).toBeVisible()
  await page.locator('#champ-image').setInputFiles({ name: 'aplat.jpg', mimeType: 'image/jpeg', buffer: await flatPhoto(1200, 800, '#c9b8dc') })
  await page.getByLabel(text.files.alt).fill('Un aplat lilas')
  await saved(page)
  await check(page, '03-article-ecrit')
  // Il manque encore les sources : pas d'envoi
  await button(page, text.steps.submit).click()
  await expect(page.getByText(text.problems.incomplete)).toBeVisible()
  await button(page, text.fields.add).click()
  await page.getByLabel(field('name')).fill('Source de test')
  await page.getByLabel(field('url')).fill('https://www.sante.fr/')
  await saved(page)
  await button(page, text.steps.submit).click()
  await expect(page.getByText(text.steps.submitted)).toBeFocused()
  await check(page, '04-en-relecture')
  const id = new URL(page.url()).pathname.split('/').at(-1)!

  // La relecture, dans un autre navigateur
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: page.viewportSize(), locale: 'fr-FR' }), other = await context.newPage(), otherErrors = watchErrors(other)
  await enterAs(other, reviewer.client)
  await go(other, '/relecture')
  await expect(other).toHaveURL('/relecture')
  await check(other, '10-relecture-accueil')
  await other.getByRole('link', { name: text.review.name.link }).click()
  await other.getByRole('textbox', { name: text.review.name.publicName }).fill('Camille Test')
  await other.getByRole('textbox', { name: text.review.name.qualification }).fill('personne de test')
  await other.getByLabel(text.review.name.shows).check()
  await check(other, '11-relecture-nom')
  await button(other, fr.account.save).click()
  await expect(other.getByText(text.review.name.saved)).toBeVisible()
  await go(other, '/relecture')
  await other.getByRole('link', { name: title }).click()
  await expect(other.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await other.waitForLoadState('networkidle')
  // Un passage sélectionné est cité dans la remarque
  await other.locator('[data-field=body] p', { hasText: 'Une phrase de test.' }).first().selectText()
  await button(other, text.review.commentOn.replace('{field}', field('body'))).click()
  await expect(other.getByText(text.comments.passage.replace('{quote}', 'Une phrase de test.'))).toBeVisible()
  await other.getByLabel(text.review.commentText).fill('À préciser.')
  await button(other, text.review.commentSend).click()
  await expect(other.getByText('À préciser.')).toBeVisible()
  await other.getByLabel(text.review.change).check()
  await check(other, '12-relecture-texte')
  await button(other, text.review.send).click()
  await expect(other.getByText(text.review.sent)).toBeFocused()

  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByText('À préciser.')).toBeVisible()
  await check(page, '05-corrections')
  await blocks.getByRole('textbox', { name: `${text.blocks.names.text} 2` }).fill('Une phrase de test, plus précise.')
  await button(page, text.comments.done).click()
  await saved(page)
  await button(page, text.steps.submit).click()
  await expect(page.getByText(text.steps.submitted)).toBeVisible()

  await other.reload({ waitUntil: 'networkidle' })
  await other.getByLabel(text.review.approve).check()
  await button(other, text.review.send).click()
  await expect(other.getByText(text.review.sent)).toBeVisible()

  // Publier redemande un code quand la connexion date
  await page.reload({ waitUntil: 'networkidle' })
  await check(page, '06-approuve')
  await age(admin.client.session!)
  await forgetLastTotp(admin.user.id)
  await button(page, text.steps.publish).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill(totpNow(admin.secret))
  await page.keyboard.press('Enter')
  await expect(page.getByText(text.steps.published)).toBeVisible()
  await check(page, '07-en-ligne')
  const { slug } = await db.content.findUniqueOrThrow({ where: { id } })
  await go(other, `/articles/${slug}`)
  await expect(other.getByText('Camille Test, personne de test')).toBeVisible()
  await check(other, '20-article')

  // Une virgule : le brouillon change, le site non
  await blocks.getByRole('textbox', { name: `${text.blocks.names.text} 2` }).fill('Une phrase, de test.')
  await saved(page)
  await expect(page.getByText(text.steps.DRAFT_ONLINE)).toBeVisible()
  await expect(button(page, text.steps.publish)).toHaveCount(0)
  await other.reload()
  await expect(other.getByText('Une phrase de test, plus précise.')).toBeVisible()
  await button(page, text.history.open).click()
  await page.getByRole('button', { name: `${text.history.compare} : ${text.history.version.replace('{n}', '2')}` }).click()
  await expect(page.locator('.history del').first()).toBeVisible()
  await check(page, '08-historique')
  await button(page, text.history.restore).click()
  await expect(page.getByText(text.history.restored.replace('{n}', '2'))).toBeVisible()
  await expect(blocks.getByRole('textbox', { name: `${text.blocks.names.text} 2` })).toHaveValue('Une phrase de test, plus précise.')

  await button(page, text.steps.unpublish).click()
  await button(page, text.steps.yes).click()
  await expect(page.getByText(text.steps.unpublished)).toBeVisible()
  expect((await other.goto(`/articles/${slug}`))!.status()).toBe(404)
  expect([...errors, ...otherErrors]).toEqual([])
  await context.close()
})

test('deux personnes sur le même texte, une coupure pendant l\'écriture, puis pendant l\'envoi d\'une image', async ({ page, context }) => {
  const errors = watchErrors(page), admin = await loginDoula('ADMIN'), second = await loginDoula('ADMIN')
  await db.user.update({ where: { id: second.user.id }, data: { firstName: 'Noor' } })
  const id = await writeArticle(admin.client, 'Texte à deux')
  await enterAs(page, admin.client)
  await go(page, `/admin/contenus/${id}`)
  await save(second.client, id, { excerpt: 'Le résumé de Noor.' })
  await page.getByLabel(field('author')).fill('Mon autrice')
  await expect(page.getByRole('heading', { name: text.conflict.title.replace('{name}', 'Noor') })).toBeVisible()
  await check(page, '30-conflit')
  // L'encadré pousse les colonnes vers le bas sans les mélanger : le texte garde la plus large
  const wide = async (part: string) => (await page.locator(`.desk > ${part}`).boundingBox())!.width
  expect(await wide('.sheet')).toBeGreaterThan(await wide('aside') - 1)
  expect((await db.content.findUniqueOrThrow({ where: { id } })).draft).toMatchObject({ excerpt: 'Le résumé de Noor.', author: 'Awa' })
  await button(page, text.conflict.theirs).click()
  await expect(page.getByLabel(field('excerpt'))).toHaveValue('Le résumé de Noor.')

  await context.setOffline(true)
  await page.getByLabel(field('author')).fill('Écrit sans connexion')
  await expect(page.locator('.saved')).toHaveText(text.saved.offline)
  await check(page, '31-coupure')
  await context.setOffline(false)
  await saved(page)
  expect((await db.content.findUniqueOrThrow({ where: { id } })).draft).toMatchObject({ author: 'Écrit sans connexion' })

  // Le premier morceau échoue : l'envoi attend, reprend, et le dit
  let cuts = 0
  await page.route('**/api/files/part?*', route => cuts++ < 1 ? route.abort() : route.continue())
  await page.locator('#champ-image').setInputFiles({ name: 'aplat.jpg', mimeType: 'image/jpeg', buffer: await flatPhoto(1600, 1000) })
  await expect(page.getByText(text.files.waiting.replace('{n}', '0'))).toBeVisible()
  await expect(page.getByText(text.files.done)).toBeAttached()
  expect(errors).toEqual([])
})

test('« Avant de publier », les relecteurs, les avis et le journal', async ({ page }) => {
  const errors = watchErrors(page), admin = await loginDoula('ADMIN')
  await enterAs(page, admin.client)
  await go(page, '/admin/publication')
  await expect(page.locator('#big')).toHaveText(text.publication.big)
  await page.locator('summary').filter({ hasText: text.publication.weekly }).first().press('Enter')
  await check(page, '40-avant-de-publier')
  await page.getByRole('link', { name: new RegExp(`^${text.publication.write} : `) }).first().press('Enter')
  await expect(page.locator('.desk .sheet')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await check(page, '41-module')

  await go(page, '/admin/doulas/relecteurs')
  await button(page, `${text.reviewers.action} : ${text.reviewers.invite}`).press('Enter')
  await page.getByLabel(text.reviewers.firstName).fill('Camille')
  const email = `relecture-${admin.user.id.slice(-8)}@example.com`
  await page.getByLabel(text.reviewers.email).fill(email)
  await button(page, text.reviewers.submit).press('Enter')
  await expect(page.getByText(text.reviewers.domainError)).toBeVisible()
  await page.getByLabel(text.reviewers.domains.LEGAL).check()
  await check(page, '42-relecteurs')
  await button(page, text.reviewers.submit).press('Enter')
  await expect(page.getByText(text.reviewers.invited)).toBeVisible()
  expect(await db.user.findUniqueOrThrow({ where: { email } })).toMatchObject({ role: 'REVIEWER', staffStatus: 'INVITED' })

  await go(page, '/admin/avis')
  await button(page, `${text.testimonials.action} : ${text.testimonials.add}`).press('Enter')
  await page.getByLabel(text.testimonials.author).fill('T.')
  await page.getByLabel(text.testimonials.text).fill('Avis fictif, écrit pour un test. Il ne sort pas de la base de test.')
  await button(page, text.testimonials.submit).press('Enter')
  await expect(page.getByText(text.testimonials.error)).toBeVisible()
  await page.getByLabel(text.testimonials.agreedOn).fill('2026-01-15')
  await button(page, text.testimonials.submit).press('Enter')
  await expect(page.getByText(text.testimonials.added)).toBeVisible()
  await check(page, '43-avis')
  await go(page, '/admin/journal')
  await check(page, '44-journal')
  expect(errors).toEqual([])
})

test('la doula prépare son profil, l\'administrateur le vérifie', async ({ page, browser, baseURL }) => {
  const errors = watchErrors(page), doula = await loginDoula(), admin = await loginDoula('ADMIN'), name = `Awa${doula.user.id.replace(/[^a-f]/g, '').slice(0, 5)}`
  await db.user.update({ where: { id: doula.user.id }, data: { firstName: name } })
  await enterAs(page, doula.client)
  await go(page, '/doula/profil')
  await check(page, '50-profil-vide')
  const id = await writeProfile(doula.client, { intro: 'Texte de test. Je suis sage-femme.' })
  await go(page, '/doula/profil')
  await expect(page.getByText(text.profile.photoYes)).toBeVisible()
  await check(page, '51-profil')
  await button(page, text.steps.submitTeam).press('Enter')
  await expect(page.getByText(text.steps.submitted)).toBeVisible()

  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: page.viewportSize(), locale: 'fr-FR' }), other = await context.newPage(), otherErrors = watchErrors(other)
  await enterAs(other, admin.client)
  await go(other, `/admin/contenus/${id}`)
  await check(other, '52-profil-a-verifier')
  await button(other, text.check.publish).click()
  await expect(other.getByText(text.problems.medical)).toBeVisible()
  await other.getByLabel(text.check.note).fill('Retirez « sage-femme », ou montre-moi ton diplôme.')
  await button(other, text.check.send).click()
  await expect(other.getByText(text.check.sent)).toBeVisible()

  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByText('Retirez « sage-femme »')).toBeVisible()
  await page.getByLabel(field('intro')).fill('Texte de test. Je suis doula.')
  await saved(page)
  await button(page, text.steps.submitTeam).click()
  await expect(page.getByText(text.steps.submitted)).toBeVisible()
  await other.reload({ waitUntil: 'networkidle' })
  await button(other, text.check.publish).click()
  await expect(other.getByText(text.steps.published)).toBeVisible()

  // L'accord se retire d'un geste : le profil part aussitôt
  await page.reload({ waitUntil: 'networkidle' })
  await button(page, text.profile.withdraw).click()
  await expect(page.getByText(text.profile.withdrawn)).toBeVisible()
  expect((await (await page.request.get('/api/content/doulas')).json() as { firstName: string }[]).map(({ firstName }) => firstName)).not.toContain(name)
  expect([...errors, ...otherErrors]).toEqual([])
  await context.close()
})

test('les aperçus montrent le brouillon dans les vrais écrans, de jour et de nuit', async ({ page }) => {
  const errors = watchErrors(page), admin = await loginDoula('ADMIN')
  await enterAs(page, admin.client)
  const KEYS = ['weekly:PREGNANCY-30', 'site:questions', 'site:seance', 'site:programme', 'site:role', 'site:paiement', 'site:entreprise', 'site:equipe', 'legal:conditions', 'alert:signes', 'listening:lieux']
  for (const key of KEYS) {
    const content = await db.content.findUnique({ where: { key }, select: { id: true } })
    expect(content, key).not.toBeNull()
    await go(page, `/admin/contenus/${content!.id}/apercu`)
    await expect(page.locator('.ruban'), key).toContainText(text.previewPage.draft)
    await check(page, `60-apercu-${key.replace(':', '-')}`)
  }
  const module = await db.content.findFirstOrThrow({ where: { kind: 'MODULE', position: 1 } })
  await save(admin.client, module.id, { title: 'Un module de test', summary: 'Un objectif de test.', body: [{ kind: 'title', text: 'Une partie' }, { kind: 'text', text: 'Une phrase.' }, { kind: 'box', text: 'Un encadré.' }] })
  await go(page, `/admin/contenus/${module.id}/apercu`)
  await expect(page.getByRole('heading', { level: 1, name: 'Un module de test' })).toBeVisible()
  await check(page, '61-apercu-module')
  await openMenu(page)
  await page.getByRole('button', { name: fr.program.night }).first().click()
  await check(page, '62-apercu-module-nuit')
  // Un lien de l'aperçu ne quitte pas l'aperçu. Sur téléphone, le menu ouvert le couvrirait.
  await page.keyboard.press('Escape')
  await page.locator('main a, a.lien').first().click()
  await expect(page).toHaveURL(/\/apercu$/)
  expect(errors).toEqual([])
})

test('accueil : aucune, une, puis quatre doulas ; aucun, puis trois articles', { tag: '@lourd' }, async ({ page }) => {
  const errors = watchErrors(page), admin = (await loginDoula('ADMIN')).client, reviewer = (await loginReviewer()).client
  // Seul à cette heure : ce que d'autres tests ont laissé en ligne est d'abord retiré
  for (const { id } of await db.content.findMany({ where: { kind: { in: ['ARTICLE', 'PROFILE'] }, publishedId: { not: null } } })) await admin.send('POST', '/api/admin/contents/unpublish', { id })
  await go(page, '/')
  await expect(page.locator('a[href="/articles"], a[href="/doulas"]')).toHaveCount(0)
  await check(page, '70-accueil-sans-doula')
  await shoot(page, '#doula', '70-aucune-doula')
  for (const path of ['/doulas', '/articles']) expect((await page.request.get(path)).status(), path).toBe(404)

  const profiles: string[] = []
  const publishDoula = async (firstName: string, background: string) => {
    const { client, user } = await loginDoula()
    await db.user.update({ where: { id: user.id }, data: { firstName } })
    const id = await writeProfile(client, {}, background)
    expect((await client.send('POST', '/api/contents/submit', { id })).status).toBe(200)
    await publishAll(admin, null, [id])
    profiles.push(id)
  }
  await publishDoula('Awa', '#e9b9c2')
  await go(page, '/')
  await expect(page.locator('#doula')).toContainText('Awa')
  await shoot(page, '#doula', '71-une-doula')
  expect((await page.request.get('/doulas')).status()).toBe(404)
  await publishDoula('Noor', '#c9b8dc')
  await publishDoula('Inès', '#f3d9b1')
  await publishDoula('Lou', '#bcd3c1')
  const articles = [await writeArticle(admin, 'Un premier article'), await writeArticle(admin, 'Un deuxième article, au titre plus long'), await writeArticle(admin, 'Un troisième article')]
  await publishAll(admin, reviewer, articles.slice(0, 2))
  await go(page, '/')
  await expect(page.locator('#articles')).toHaveCount(0)
  await publishAll(admin, reviewer, articles.slice(2))
  await go(page, '/')
  await check(page, '72-accueil-quatre-doulas')
  await shoot(page, '#doula', '73-quatre-doulas')
  await shoot(page, '#articles', '74-trois-articles')
  await go(page, '/doulas')
  await expect(page.getByRole('heading', { level: 2 })).toContainText(['Awa', 'Inès', 'Lou', 'Noor'])
  await check(page, '75-doulas')
  await go(page, '/articles')
  await check(page, '76-articles')
  for (const id of [...profiles, ...articles]) await admin.send('POST', '/api/admin/contents/unpublish', { id })
  expect((await page.request.get('/articles')).status()).toBe(404)
  expect(errors).toEqual([])
})
