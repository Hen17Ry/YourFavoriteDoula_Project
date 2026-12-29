import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import text from '../../i18n/pages/carnet.fr.json' with { type: 'json' }
import start from '../../prisma/depart/carnet.json' with { type: 'json' }
import { pauseJourney } from '../../server/utils/pause'
import { acceptNotebook } from '../../server/utils/notebook'
import { createPlan, createVisit, db, giveProgram } from '../db/factories'
import type { Client } from './client'
import { BASE, loginDoula, loginMother } from './client'
import { checkScreen } from './screen'
import { expect, test } from './test'

const captures = 'design/captures/etape11'
test.use({ timezoneId: 'Europe/Paris', colorScheme: 'light' })
test.describe.configure({ mode: 'parallel', timeout: 180_000 })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const DAY = 86_400_000, birth = start.naissance.prompts, after = start.apres.prompts
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => expect(page.locator('.saved [data-state=saved]')).toBeVisible()
async function check(page: Page, name: string) {
  await checkScreen(page, `${captures}/${name}`)
  const size = page.viewportSize()!
  if (size.width < 1440) return
  await page.setViewportSize({ width: 768, height: 1024 })
  await checkScreen(page, `${captures}/${name}`)
  await page.setViewportSize(size)
}
const enter = async (page: Page, client: Client, path: string) => {
  await page.context().clearCookies()
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(path, { waitUntil: 'networkidle' })
}
async function claire(accepted = true) {
  const { client, user } = await loginMother()
  await db.user.update({ where: { id: user.id }, data: { firstName: 'Claire' } })
  const { enrollment, doulaId } = await giveProgram(user.id)
  if (accepted) await acceptNotebook(db, user.id)
  return { client, user, enrollment, doulaId }
}
const day = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)

test('plan de naissance : de l\'accueil à la feuille, tout s\'enregistre, rien n\'est obligatoire', async ({ page }) => {
  const { client } = await claire(false)
  await enter(page, client, '/espace')
  await expect(page.locator('main')).toContainText('Tu peux écrire ce que tu aimerais pour la naissance')
  await page.getByRole('link', { name: 'Ouvrir mon plan de naissance' }).click()
  await expect(page).toHaveTitle('Mon carnet · YourFavoriteDoula')
  await button(page, text.consent.action).click()
  await expect(page.getByText(text.consent.check)).toBeVisible()
  await check(page, '01-accord')
  await page.locator('.consent input').check()
  await button(page, text.consent.action).click()
  await button(page, text.plan.begin).click()

  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toHaveText(birth[0]!.prompt)
  await expect(title).toBeFocused()
  await page.getByLabel(text.plan.ownOnly).fill('Karim. <b>Ma sœur</b> si elle peut.')
  await saved(page)
  await check(page, '02-question-texte')
  await button(page, text.plan.next).click()
  await expect(title).toHaveText(birth[1]!.prompt)
  await button(page, text.plan.skip).click()
  await page.getByLabel('Une lumière douce').check()
  await page.getByLabel('Ma musique').check()
  await saved(page)
  await check(page, '03-question-choix')
  // Le bouton « retour » du téléphone reste dans le plan
  await page.goBack()
  await expect(title).toHaveText(birth[1]!.prompt)
  await page.goForward()
  await expect(page.getByLabel('Ma musique')).toBeChecked()
  await button(page, text.plan.next).click()
  await page.getByLabel(text.plan.ask).check()
  await saved(page)
  await button(page, text.plan.end).click()
  await expect(title).toHaveText(text.plans.BIRTH.name)
  await expect(page.locator('main')).toContainText('<b>Ma sœur</b>')
  await expect(page.locator('main')).not.toContainText(/\d+ ?%|retard|sur 13/)
  await check(page, '04-plan')

  await button(page, text.plan.asksAdd).click()
  await expect(page.getByText(text.plan.asksNew)).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('main')).toContainText('Karim.')
  await page.getByRole('link', { name: text.plan.sheet }).click()
  await expect(page.locator('main h1')).toHaveText(text.plans.BIRTH.sheet)
  await expect(page).toHaveTitle('YourFavoriteDoula')
  await expect(page.getByText(text.sheet.page)).toBeVisible()
  await check(page, '05-feuille')
})

test('plan pour l\'après, au clavier : une personne, un numéro, les signes d\'alerte', async ({ page, browserName }) => {
  const { client } = await claire()
  await enter(page, client, '/espace/carnet/apres')
  await expect(page.locator('main a[href="/signes-alerte"]')).toHaveText(text.plan.alertLink)
  await expect(page.locator('main')).toContainText(text.plan.alertDraft)
  // Safari sur iPhone : Tab ne passe pas sur les boutons sans réglage. Ailleurs, tout se fait au clavier
  const press = async (name: string) => {
    if (browserName === 'webkit') return button(page, name).click()
    await button(page, name).focus()
    await page.keyboard.press('Enter')
  }
  await press(text.plan.begin)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(after[0]!.prompt)
  await press(text.plan.personAdd)
  await expect(page.getByLabel(text.plan.personName)).toBeFocused()
  await page.keyboard.type('Inès')
  await page.getByLabel(text.plan.personPhone).fill('demain')
  await expect(page.getByText(text.plan.phoneError)).toBeVisible()
  await page.getByLabel(text.plan.personPhone).fill('06 00 00 00 00')
  await page.getByLabel(text.plan.personRole).fill('Les courses du mardi')
  await saved(page)
  await check(page, '06-personnes')
  await press(text.plan.end)
  await expect(page.locator('main a[href="tel:0600000000"]')).toBeVisible()
  await check(page, '07-plan-apres')
})

test('rendez-vous médical : noter, préparer, cocher, reporter, partager, supprimer', async ({ page }) => {
  const { client, user, enrollment, doulaId } = await claire()
  await enter(page, client, '/espace/carnet')
  await check(page, '08-carnet')
  await page.getByRole('link', { name: `${text.open} : ${text.visits}` }).click()
  await button(page, text.visit.add).click()
  await page.getByLabel(text.visit.kind).fill('Échographie')
  await page.getByLabel(text.visit.day).fill(day(5))
  await button(page, text.visit.addSubmit).click()
  await expect(page.getByText(text.visit.both)).toBeVisible()
  await page.getByLabel(text.visit.time).fill('09:30')
  await check(page, '09-noter')
  await button(page, text.visit.addSubmit).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Échographie')
  for (const question of ['Première', 'Deuxième']) {
    await page.getByLabel(text.visit.newQuestion).fill(question)
    await page.keyboard.press('Enter')
  }
  await button(page, 'Monter la question 2').click()
  await expect(page.locator('ol textarea').first()).toHaveValue('Deuxième')
  await expect(button(page, 'Descendre la question 1')).toBeFocused()
  await page.locator('ol').getByLabel(`${text.visit.asked} : Deuxième`).check()
  await page.getByLabel(text.visit.answer).fill('Tout est noté.')
  await page.getByLabel(text.visit.notes).fill('Une note.')
  await saved(page)
  await check(page, '10-rendez-vous')

  // Rappel : éteint au départ
  await expect(page.locator('main')).toContainText(text.visit.reminder.off)
  await button(page, text.visit.reminder.edit).click()
  await check(page, '11-rappel')
  await button(page, text.visit.reminder.save).click()
  await expect(page.locator('main')).toContainText('Rappel par e-mail, la veille, à la même heure.')
  expect(await db.medicalVisit.findFirst({ where: { userId: user.id } })).toMatchObject({ reminder: 'EMAIL', reminderHours: 24 })

  // Le fichier calendrier ne dit que l'heure
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, text.visit.calendar.action).click()])
  expect(file.suggestedFilename()).toBe('rendez-vous.ics')
  const chunks: Buffer[] = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer)
  expect(Buffer.concat(chunks).toString()).toContain('SUMMARY:Rendez-vous')
  expect(Buffer.concat(chunks).toString()).not.toMatch(/Échographie|Première|Deuxième|médical|doula/i)

  await button(page, text.visit.carry).click()
  await expect(page.locator('main')).toContainText('1 question reportée.')
  await expect(page.locator('.moved')).toHaveText(text.visit.carried)

  // Partager : on lui dit qui lira quoi, puis la doula lit, puis plus rien
  await button(page, 'Partager avec Awa').click()
  await expect(page.locator('main')).toContainText('Awa lira tout ce qui est écrit ici')
  await button(page, text.share.confirm).click()
  await expect(page.locator('main')).toContainText('C’est partagé avec Awa.')
  const read = async () => db.notebookShare.count({ where: { enrollmentId: enrollment.id, doulaId, withdrawnAt: null } })
  expect(await read()).toBe(1)
  await button(page, text.share.stop).click()
  await expect(page.locator('main')).toContainText('C’est arrêté. Awa ne voit plus rien.')
  expect(await read()).toBe(0)

  await button(page, text.remove.visit).click()
  await expect(page.locator('main')).toContainText(text.remove.text)
  await button(page, text.remove.confirm).click()
  await expect(page).toHaveURL(/\/rendez-vous$/)
  await expect(page.locator('main li')).toHaveCount(1)
  await check(page, '12-liste')
})

test('effacer le carnet : une copie est proposée avant, puis il ne reste rien', async ({ page }) => {
  const { client, user } = await claire(), plan = await createPlan(user.id, 'Un texte à garder'), erase = text.erase
  await enter(page, client, '/espace/carnet')
  await button(page, erase.open).click()
  await expect(page.locator('main')).toContainText(erase.keep)
  await check(page, '14-effacer')
  await expect(page.getByRole('link', { name: erase.export })).toHaveAttribute('href', '/espace/compte')
  await page.getByRole('link', { name: /^Imprimer « / }).click()
  await expect(page).toHaveURL(new RegExp(`/espace/feuille/${plan.id}$`))
  await expect(page.locator('main')).toContainText('Un texte à garder')
  await page.goBack()
  await button(page, erase.open).click()
  await button(page, erase.confirm).click()
  await expect(page.locator('main')).toContainText(erase.done)
  expect(await db.plan.count({ where: { userId: user.id } })).toBe(0)
})

test('sans réseau, puis deux onglets : l\'écran dit la vérité et rien n\'est écrasé', async ({ page, context }) => {
  const { client, user } = await claire()
  await enter(page, client, '/espace/carnet/naissance')
  await button(page, text.plan.begin).click()
  const field = page.getByLabel(text.plan.ownOnly)
  await context.setOffline(true)
  await field.fill('Écrit sans réseau')
  await expect(page.locator('.saved')).toContainText('Pas de réseau')
  expect(await db.plan.count({ where: { userId: user.id } })).toBe(0)
  await check(page, '13-sans-reseau')
  // Elle peut continuer : tout partira ensemble
  await button(page, text.plan.next).click()
  await expect(page.locator('main h1')).toHaveText(birth[1]!.prompt)
  await field.fill('La suite')
  await context.setOffline(false)
  await saved(page)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByLabel(text.plan.ownOnly)).toHaveValue('La suite')

  const other = await context.newPage()
  await other.goto('/espace/carnet/naissance', { waitUntil: 'networkidle' })
  await other.getByRole('button', { name: `${text.plan.change} : ${birth[1]!.prompt}` }).click()
  await other.getByLabel(text.plan.ownOnly).fill('Depuis le second onglet')
  await saved(other)
  await other.close()
  await field.fill('Depuis le premier onglet')
  const block = page.locator('.other')
  await expect(block).toContainText('Depuis le second onglet')
  await expect(field).toHaveValue('Depuis le premier onglet')
  await check(page, '14-deux-versions')
  await button(page, text.conflict.mine).click()
  await saved(page)
  await expect(block).toHaveCount(0)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(field).toHaveValue('Depuis le premier onglet')
})

test('le réseau revient pendant qu\'un envoi échoue : il repart aussitôt', async ({ page, context }) => {
  const { client } = await claire()
  await enter(page, client, '/espace/carnet/naissance')
  await button(page, text.plan.begin).click()
  let fail = () => {}, sent = 0
  const broken = new Promise<void>(resolve => fail = resolve)
  await page.route('**/api/mother/notebook/answer', async (route) => {
    if (sent++) return route.continue()
    await broken
    await route.abort()
  })
  await page.getByLabel(text.plan.ownOnly).fill('Écrit au mauvais moment')
  await expect.poll(() => sent).toBe(1)
  await context.setOffline(true)
  await context.setOffline(false)
  fail()
  await saved(page)
  expect(sent).toBe(2)
})

test('pause : aucun rappel ni invitation, ses textes restent, derrière un geste', async ({ page }) => {
  const { client, user } = await claire()
  await createPlan(user.id, 'Un texte gardé')
  await createVisit(user.id, 'Un suivi', new Date(Date.now() + 2 * DAY))
  await pauseJourney(db, user.id, true)
  await enter(page, client, '/espace')
  await expect(page.locator('main')).not.toContainText(/carnet|plan de naissance/i)
  await page.goto('/espace/compte', { waitUntil: 'networkidle' })
  await page.getByRole('link', { name: 'Mon carnet', exact: true }).click()
  await expect(page.locator('main')).toContainText(text.pausedLead)
  await expect(page.locator('main')).not.toContainText(/bébé|naissance|grossesse|accouche/i)
  await check(page, '15-pause')
  await page.getByRole('link', { name: `${text.open} : ${text.plans.BIRTH.quiet}` }).click()
  await expect(page.locator('main')).toContainText(text.plan.quiet)
  await expect(page.locator('main')).not.toContainText('Un texte gardé')
  await expect(button(page, text.plan.resume)).toHaveCount(0)
  await button(page, text.plan.read).click()
  await expect(page.locator('main')).toContainText('Un texte gardé')
})

test('la doula lit ce qui est partagé, et rien ne se modifie', async ({ page }) => {
  const { client, user } = await loginDoula(), her = await loginMother()
  await db.user.update({ where: { id: her.user.id }, data: { firstName: 'Claire' } })
  const { enrollment } = await giveProgram(her.user.id, { doulaId: user.id })
  const plan = await createPlan(her.user.id, 'Lu par ma doula'), visit = await createVisit(her.user.id, 'Pas partagé')
  const share = { motherId: her.user.id, doulaId: user.id, enrollmentId: enrollment.id, grantedAt: new Date() }
  await enter(page, client, `/doula/clientes/${enrollment.id}`)
  await expect(page.getByRole('link', { name: 'Lire ce qu’elle partage' })).toHaveCount(0)
  const { id } = await db.notebookShare.create({ data: { ...share, planId: plan.id } })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('link', { name: 'Lire ce qu’elle partage' }).click()
  await expect(page.locator('main')).toContainText('Lu par ma doula')
  await expect(page.locator('main')).not.toContainText('Pas partagé')
  await expect(page.locator('main :is(input, textarea)')).toHaveCount(0)
  await check(page, '16-doula')
  await db.notebookShare.update({ where: { id }, data: { withdrawnAt: new Date() } })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('main')).toContainText(text.doula.none)
  expect(visit.id).toBeTruthy()
})

for (const [paper, width, height] of [['a4', 595, 842], ['letter', 612, 792]] as const) {
  test(`impression ${paper} : le bon format, un nom de fichier neutre, jamais de texte coupé`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Seul Chromium imprime en PDF dans un test')
    const { client, user } = await claire()
    await db.user.update({ where: { id: user.id }, data: { country: paper === 'a4' ? 'FR' : 'CA' } })
    const long = await createPlan(user.id, Array.from({ length: 60 }, (_, i) => `Ligne ${i} de mon texte.`).join('\n'))
    const print = async () => {
      const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
      return { boxes: [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map(([, w, h]) => [Math.round(Number(w)), Math.round(Number(h))]), pdf }
    }
    await enter(page, client, `/espace/feuille/${long.id}`)
    await expect(page.locator(`input[value=${paper}]`)).toBeChecked()
    await expect(page.locator('.tools [role=status]')).toContainText('2 pages')
    const two = await print()
    expect(two.boxes).toHaveLength(2)
    // Le fichier porte le titre de la page : il ne dit rien
    expect(two.pdf).not.toMatch(/\/Title \([^)]*(?:naissance|accouche|Claire)/)
    for (const [w, h] of two.boxes) expect([Math.abs(w! - width) <= 1, Math.abs(h! - height) <= 1]).toEqual([true, true])
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.tools')).toBeHidden()
    await expect(page.locator('.paper')).toContainText('Ligne 59 de mon texte.')
    expect(await page.locator('.paper .words').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(11 * 4 / 3, 2)
    await page.screenshot({ path: `${captures}/17-impression-${paper}-${page.viewportSize()!.width}.png`, fullPage: true })
    await page.emulateMedia({ media: null })
    // Trop long : elle est prévenue, et elle choisit
    const { id } = await createPlan(user.id, Array.from({ length: 140 }, (_, i) => `Ligne ${i}.`).join('\n'), 'POSTPARTUM')
    await page.goto(`/espace/feuille/${id}`, { waitUntil: 'networkidle' })
    await expect(page.getByText(text.sheet.long)).toBeVisible()
    await check(page, `18-trop-long-${paper}`)
    const pages = Number(/(\d+) pages/.exec(await page.locator('.tools [role=status]').innerText())![1])
    expect((await print()).boxes).toHaveLength(pages)
    await page.locator('details input').first().uncheck()
    await expect(page.locator('.paper')).not.toContainText('Ligne 0.')
    expect(await db.plan.count({ where: { userId: user.id } })).toBe(2)
  })
}
