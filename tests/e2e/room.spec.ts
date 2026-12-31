import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { promisify } from 'node:util'
import type { Browser, Page } from '@playwright/test'
import room from '../../i18n/pages/appel.fr.json' with { type: 'json' }
import { db } from '../db/factories'
import { grantNotebook } from '../db/rooms'
import { countVideoBytes, enter, hearsSound, makeMeeting, openSeat, seesVideo } from './room'
import { checkScreen } from './screen'
import { expect, test } from './test'

const r = room.room, captures = 'design/captures/appels'
/** Le service vidéo des tests, et lui seul. Les tests qui l'arrêtent passent seuls. */
const docker = (...args: string[]) => promisify(execFile)('docker', ['compose', '--profile', 'e2e', ...args, 'livekit-e2e'])
test.beforeAll(() => mkdir(captures, { recursive: true }))
/** WebKit sous Linux n'a ni caméra simulée, ni WebRTC : il vérifie les écrans, pas le son ni l'image. */
const hasRtc = (name: string) => name !== 'webkit'

test('un vrai appel : attente, image et son, caméra coupée, audio seul, discussion, sortie', async ({ browser, browserName, viewport }) => {
  test.skip(!hasRtc(browserName), 'Pas de WebRTC dans ce navigateur sous Linux')
  test.setTimeout(90_000)
  const { id, doula, mothers } = await makeMeeting('appointment')
  const mother = await openSeat(browser, mothers[0]!.client, { viewport }), host = await openSeat(browser, doula.client, { viewport })
  const button = (page: typeof mother.page, name: string) => page.locator('.controls').getByRole('button', { name })

  await mother.page.goto(`/espace/appel/${id}`, { waitUntil: 'networkidle' })
  // Rien n'est demandé avant un geste
  await expect(mother.page.getByText(r.check.none)).toBeVisible()
  await mother.page.getByRole('button', { name: r.check.try }).click()
  await expect(mother.page.getByText(r.check.ready)).toBeVisible()
  await checkScreen(mother.page, `${captures}/01-essai`)
  await mother.page.getByRole('button', { name: r.enter.camera }).click()
  // Sa doula n'est pas là : un écran calme, et aucun jeton
  await expect(mother.page.getByRole('heading', { name: r.waiting.title })).toBeVisible()
  await checkScreen(mother.page, `${captures}/02-attente`)

  await host.page.goto(`/doula/appel/${id}`, { waitUntil: 'networkidle' })
  await host.page.getByRole('button', { name: r.enter.camera }).click()
  await expect(host.page.getByRole('heading', { name: 'Rendez-vous avec Julie' })).toBeVisible()
  await expect(mother.page.getByRole('heading', { name: 'Rendez-vous avec Awa' })).toBeVisible({ timeout: 15_000 })
  await Promise.all([seesVideo(mother.page), seesVideo(host.page), hearsSound(mother.page), hearsSound(host.page)])
  expect(await countVideoBytes(mother.page)).toBeGreaterThan(5000)
  await checkScreen(mother.page, `${captures}/03-appel`)
  await checkScreen(host.page, `${captures}/04-appel-doula`)
  await fitsSmallest(host.page)

  await button(host.page, r.live.camera).click()
  await expect(mother.page.locator('.tile.big')).toContainText(r.live.cameraOff)
  await button(host.page, r.live.camera).click()
  await seesVideo(mother.page)
  await button(host.page, r.live.mic).click()
  await expect(mother.page.locator('.tile.big').getByRole('img', { name: r.live.micOff })).toBeVisible()

  // Audio seul : plus aucune image, dans les deux sens, et le son continue
  await button(mother.page, r.live.audio).click()
  await expect(mother.page.locator('.tile video')).toHaveCount(0)
  await expect.poll(() => countVideoBytes(mother.page)).toBe(0)
  await expect(host.page.locator('.tile.big')).toContainText(r.live.cameraOff)
  await checkScreen(mother.page, `${captures}/05-audio-seul`)

  await button(mother.page, r.live.write).click()
  await mother.page.getByLabel(r.chat.label).fill('Je vous entends bien.')
  await mother.page.getByRole('button', { name: r.chat.send }).click()
  await button(host.page, r.live.write).click()
  await expect(host.page.getByRole('log')).toContainText('Je vous entends bien.')
  await checkScreen(host.page, `${captures}/06-discussion`)
  if (viewport!.width < 1024) for (const { page } of [mother, host]) await page.getByRole('button', { name: r.live.close }).click()

  // Elle sort, puis revient : la même place
  await button(mother.page, r.live.leave).click()
  await expect(mother.page.getByRole('heading', { name: r.after.mother.title })).toBeFocused()
  await checkScreen(mother.page, `${captures}/07-apres`)
  await mother.page.getByRole('button', { name: r.after.mother.come }).click()
  await mother.page.getByRole('button', { name: r.enter.plain }).click()
  await expect(mother.page.locator('.tile.big')).toBeVisible({ timeout: 15_000 })
  expect(await db.roomMember.count({ where: { room: { appointmentId: id } } })).toBe(2)

  // La doula termine : la mère voit la suite, et rien n'est conclu à la place de la doula
  await button(host.page, r.live.leave).click()
  await checkScreen(host.page, `${captures}/08-quitter`)
  await host.page.getByRole('button', { name: r.quit.end }).click()
  await expect(host.page.getByRole('link', { name: r.after.doula.appointmentAction })).toBeVisible()
  await expect(mother.page.getByRole('heading', { name: r.after.endedTitle })).toBeVisible({ timeout: 15_000 })
  await checkScreen(host.page, `${captures}/09-apres-doula`)
  expect((await db.appointment.findUniqueOrThrow({ where: { id } })).status).toBe('SCHEDULED')

  // Seulement la présence : arrivée, départ, début, fin
  await expect.poll(async () => {
    const saved = await db.room.findFirstOrThrow({ where: { appointmentId: id }, include: { members: true } })
    return saved.startedAt !== null && saved.endedAt !== null && saved.members.every(({ joinedAt, leftAt }) => joinedAt && leftAt)
  }).toBe(true)
  expect([...mother.errors, ...host.errors]).toEqual([])
  await mother.close()
  await host.close()
})

/** Le plus petit téléphone : rien ne dépasse, et chaque commande reste entière. */
async function fitsSmallest(page: Page) {
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: 640 })
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.controls button')].filter(e => e.scrollWidth > e.clientWidth || e.getBoundingClientRect().right > innerWidth).map(e => e.textContent))).toEqual([])
  await page.setViewportSize(size)
}

/** La mère et sa doula sont déjà dans la salle, avec leur caméra. */
async function startCall(browser: Browser, kind: Parameters<typeof makeMeeting>[0], viewport: { width: number, height: number } | null) {
  const meeting = await makeMeeting(kind), { id, doula, mothers } = meeting
  const host = await openSeat(browser, doula.client, { viewport }), mother = await openSeat(browser, mothers[0]!.client, { viewport })
  await enter(host.page, `/doula/appel/${id}`)
  await enter(mother.page, `/espace/appel/${id}`)
  await seesVideo(mother.page)
  return { ...meeting, host, mother, close: () => Promise.all([host.close(), mother.close()]) }
}
test('le réseau se coupe, puis revient : la même place, sans rien toucher', { tag: '@lourd' }, async ({ browser, browserName, viewport }) => {
  test.skip(!hasRtc(browserName), 'Pas de WebRTC dans ce navigateur sous Linux')
  test.setTimeout(150_000)
  const { id, mother, host, close } = await startCall(browser, 'appointment', viewport)
  const before = await db.roomMember.findMany({ where: { room: { appointmentId: id } }, orderBy: { id: 'asc' }, select: { identity: true } })
  // Le site ne répond plus, mais l'image passe encore : l'appel continue
  mother.cut()
  expect(await countVideoBytes(mother.page)).toBeGreaterThan(5000)
  mother.restore()
  // Plus rien ne passe, ni image, ni son, ni messages : le service vidéo entier est figé
  await docker('pause')
  try {
    await expect(mother.page.getByText(r.live.reconnecting)).toBeVisible({ timeout: 30_000 })
    expect(await countVideoBytes(mother.page)).toBe(0)
    await checkScreen(mother.page, `${captures}/10-coupure`)
  }
  finally {
    await docker('unpause')
  }
  await expect(mother.page.getByText(r.live.reconnecting)).toBeHidden({ timeout: 40_000 })
  await expect.poll(() => countVideoBytes(mother.page), { timeout: 20_000 }).toBeGreaterThan(5000)
  await expect(host.page.locator('.tile.big')).toHaveCount(1)
  expect(await db.roomMember.findMany({ where: { room: { appointmentId: id } }, orderBy: { id: 'asc' }, select: { identity: true } })).toEqual(before)
  await close()
})

test('annulé pendant l\'appel : tout le monde sort, et personne ne rentre', async ({ browser, browserName, viewport }) => {
  test.skip(!hasRtc(browserName), 'Pas de WebRTC dans ce navigateur sous Linux')
  test.setTimeout(90_000)
  const { id, mother, host, mothers, close } = await startCall(browser, 'call', viewport)
  await db.discoveryCall.update({ where: { id }, data: { status: 'CANCELLED' } })
  await Promise.all([mother, host].map(({ page }) => expect(page.locator('.call')).toHaveCount(0, { timeout: 25_000 })))
  await expect(mother.page.getByRole('heading', { name: r.after.endedTitle })).toBeVisible()
  expect((await mothers[0]!.client.send('POST', '/api/mother/room/enter', { id })).status).toBe(409)
  await mother.page.reload({ waitUntil: 'networkidle' })
  await expect(mother.page.getByRole('heading', { name: r.cancelled.title })).toBeVisible()
  await checkScreen(mother.page, `${captures}/11-annule`)
  await close()
})

test('en groupe : micro coupé à l\'entrée, prénoms, main levée, micro coupé par la doula, sortie', async ({ browser, browserName, viewport }) => {
  test.skip(!hasRtc(browserName), 'Pas de WebRTC dans ce navigateur sous Linux')
  test.setTimeout(120_000)
  const { id, doula, mothers } = await makeMeeting('session', { mothers: 2 })
  const host = await openSeat(browser, doula.client, { viewport }), [julie, nina] = [await openSeat(browser, mothers[0]!.client, { viewport }), await openSeat(browser, mothers[1]!.client, { viewport })]
  const button = (page: Page, name: string) => page.locator('.controls').getByRole('button', { name, exact: true })
  await enter(host.page, `/doula/appel/${id}`)
  await enter(julie!.page, `/espace/appel/${id}`)
  await enter(nina!.page, `/espace/appel/${id}`, r.enter.plain)
  await expect(host.page.locator('.tile')).toHaveCount(3, { timeout: 15_000 })
  for (const { page } of [host, julie!, nina!]) await expect(button(page, r.live.mic)).toHaveAttribute('aria-pressed', 'false')
  // Des prénoms, jamais une adresse
  expect(await julie!.page.locator('.scene').innerText()).toContain('Nina')
  for (const { user } of mothers) expect(await julie!.page.content()).not.toContain(user.email.split('@')[0]!)
  // Elle seule partage son écran
  await expect(button(julie!.page, r.live.share)).toHaveCount(0)
  await button(nina!.page, r.live.hand).click()
  await expect(host.page.locator('.tile').filter({ hasText: 'Nina' }).getByText(r.live.handUp)).toBeVisible()
  await button(julie!.page, r.live.mic).click()
  await expect(button(julie!.page, r.live.mic)).toHaveAttribute('aria-pressed', 'true')
  if (viewport!.width < 1024) await host.page.locator('header button').click()
  await expect(host.page.getByRole('heading', { name: r.people.title })).toBeVisible()
  await checkScreen(host.page, `${captures}/12-groupe-doula`)
  await checkScreen(julie!.page, `${captures}/13-groupe-mere`)
  await fitsSmallest(julie!.page)
  await host.page.getByRole('button', { name: `${r.people.mute} : Julie` }).click()
  await expect(button(julie!.page, r.live.mic)).toHaveAttribute('aria-pressed', 'false')
  // Aucun bouton pour l'allumer à sa place
  await expect(host.page.locator('aside').getByRole('button', { name: r.people.mute })).toHaveCount(0)
  await host.page.getByRole('button', { name: `${r.people.remove} : Nina` }).click()
  await host.page.getByRole('button', { name: r.people.removeSure }).click()
  await expect(nina!.page.getByRole('heading', { name: r.after.removedTitle })).toBeVisible({ timeout: 15_000 })
  await checkScreen(nina!.page, `${captures}/14-sortie`)
  expect((await mothers[1]!.client.send('POST', '/api/mother/room/enter', { id })).data.data).toEqual({ code: 'room-excluded' })
  await host.page.getByRole('button', { name: `${r.people.readmit} : Nina` }).click()
  await enter(nina!.page, `/espace/appel/${id}`, r.enter.plain)
  await expect(host.page.locator('.tile')).toHaveCount(3, { timeout: 15_000 })
  expect([...host.errors, ...julie!.errors, ...nina!.errors]).toEqual([])
  await Promise.all([host, julie!, nina!].map(({ close }) => close()))
})

test('avant l\'heure, par téléphone, autorisation refusée : chaque écran dit quoi faire', async ({ browser, viewport }) => {
  const early = await makeMeeting('appointment', { start: 60 }), mother = await openSeat(browser, early.mothers[0]!.client, { viewport })
  // La personne refuse la caméra dans son navigateur
  await mother.context.addInitScript(() => {
    const refuse = () => Promise.reject(new DOMException('', 'NotAllowedError'))
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = refuse
    else Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: refuse, enumerateDevices: () => Promise.resolve([]), addEventListener: () => {} } })
  })
  await mother.page.goto(`/espace/appel/${early.id}`, { waitUntil: 'networkidle' })
  await expect(mother.page.getByText('La salle ouvre 10 minutes avant')).toBeVisible()
  await expect(mother.page.getByRole('button', { name: r.enter.camera })).toHaveCount(0)
  await checkScreen(mother.page, `${captures}/15-avant-heure`)
  await mother.page.getByRole('button', { name: r.check.try }).click()
  await expect(mother.page.getByText(r.check.refusedText)).toBeVisible()
  await checkScreen(mother.page, `${captures}/16-refuse`)
  const phone = await makeMeeting('call')
  await db.discoveryCall.update({ where: { id: phone.id }, data: { channel: 'PHONE', phone: '+33612345678' } })
  const other = await openSeat(browser, phone.mothers[0]!.client, { viewport })
  await other.page.goto(`/espace/appel/${phone.id}`, { waitUntil: 'networkidle' })
  await expect(other.page.getByRole('heading', { name: r.phone.title })).toBeVisible()
  await checkScreen(other.page, `${captures}/17-telephone`)
  await mother.close()
  await other.close()
})

test('questions préparées : écrites avant, montrées à la doula une par une', async ({ browser, viewport }) => {
  const { id, doula, mothers } = await makeMeeting('appointment', { start: 60 })
  const mother = await openSeat(browser, mothers[0]!.client, { viewport }), host = await openSeat(browser, doula.client, { viewport })
  await mother.page.goto(`/espace/appel/${id}`, { waitUntil: 'networkidle' })
  const add = async (text: string, isShared: boolean) => {
    await mother.page.getByRole('button', { name: r.questions.add }).click()
    if (text === 'Pour moi seule') {
      await mother.page.locator('form.consent input').check()
      await mother.page.locator('form.consent .btn').click()
    }
    await mother.page.getByLabel(r.questions.label).fill(text)
    if (isShared) await mother.page.getByLabel(r.questions.share).check()
    await mother.page.getByRole('button', { name: r.questions.save, exact: true }).click()
    await expect(mother.page.getByText(text)).toBeVisible()
  }
  await add('Pour moi seule', false)
  await add('Comment se passe la première semaine ?', true)
  await checkScreen(mother.page, `${captures}/18-questions`)
  await host.page.goto(`/doula/appel/${id}`, { waitUntil: 'networkidle' })
  await expect(host.page.getByText('Comment se passe la première semaine ?')).toBeVisible()
  await expect(host.page.getByText('Pour moi seule')).toHaveCount(0)
  await checkScreen(host.page, `${captures}/19-questions-doula`)
  await mother.close()
  await host.close()
})

test('panne du service vidéo : message clair, lien de secours s\'il est activé, et le reste du site marche', { tag: '@lourd' }, async ({ browser, browserName, viewport }) => {
  test.setTimeout(120_000)
  const { id, mothers } = await makeMeeting('appointment'), mother = await openSeat(browser, mothers[0]!.client, { viewport })
  const { backupLinkEnabledAt } = await db.setting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
  const setBackup = (backupLinkEnabledAt: Date | null) => db.setting.update({ where: { id: 1 }, data: { backupLinkEnabledAt } })
  try {
    await docker('stop', '-t', '1')
    await setBackup(null)
    await mother.page.goto(`/espace/appel/${id}`, { waitUntil: 'networkidle' })
    await mother.page.getByRole('button', { name: r.enter.plain }).click()
    await expect(mother.page.getByRole('heading', { name: r.off.title })).toBeVisible({ timeout: 15_000 })
    await expect(mother.page.getByRole('link', { name: r.off.backupAction })).toHaveCount(0)
    await checkScreen(mother.page, `${captures}/20-panne`)
    await setBackup(new Date())
    await mother.page.reload({ waitUntil: 'networkidle' })
    await mother.page.getByRole('button', { name: r.enter.plain }).click()
    const link = mother.page.getByRole('link', { name: r.off.backupAction })
    await expect(link).toHaveAttribute('href', 'https://visio.example.com/secours')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await checkScreen(mother.page, `${captures}/21-secours`)
    for (const path of ['/', '/signes-alerte', '/espace', '/espace/rendez-vous', '/api/health']) expect((await mother.page.request.get(path)).status(), path).toBe(200)
  }
  finally {
    await setBackup(backupLinkEnabledAt)
    await docker('start')
  }
  // Il revient : elle n'a rien à faire, elle attend sa doula
  if (hasRtc(browserName)) await expect(mother.page.getByRole('heading', { name: r.waiting.title })).toBeVisible({ timeout: 40_000 })
  await mother.close()
})

test('enregistrement : demander, le voyant des deux côtés, refuser sans conséquence', async ({ browser, browserName, viewport }) => {
  test.skip(!hasRtc(browserName), 'Pas de WebRTC dans ce navigateur sous Linux')
  test.setTimeout(90_000)
  const { id, doula, mothers } = await makeMeeting('appointment'), q = r.recording
  await grantNotebook(mothers[0]!.user.id)
  const host = await openSeat(browser, doula.client, { viewport }), mother = await openSeat(browser, mothers[0]!.client, { viewport })
  await enter(host.page, `/doula/appel/${id}`)
  await enter(mother.page, `/espace/appel/${id}`)
  await expect(host.page.locator('.tile.big')).toHaveCount(1, { timeout: 20_000 })
  // Réglage éteint : aucun bouton, nulle part
  await expect(host.page.getByText(q.ask.title)).toHaveCount(0)
  // Le vrai service a son propre essai (pnpm recording:test). Ici, ses réponses sont remplacées pour voir chaque écran
  let state = 'idle'
  const sent: unknown[] = []
  for (const { page } of [mother, host]) {
    await page.route(/\/api\/(?:mother|doula)\/room\?/, async (route) => {
      const answer = await route.fetch()
      await route.fulfill({ response: answer, json: { ...await answer.json(), recording: { state, days: 30, isMade: false } } })
    })
    await page.route('**/room/recording', async (route) => {
      const body = route.request().postDataJSON() as { action: string }
      sent.push(body)
      state = { ask: 'asked', refuse: 'refused', accept: 'running', stop: 'idle' }[body.action]!
      await route.fulfill({ json: { ok: true } })
    })
  }
  // La page de la doula se relit quand la mère change quelque chose : ici, une question ajoutée
  const isNarrow = viewport!.width < 1024
  if (isNarrow) for (const { page } of [mother, host]) await page.locator('header button.side').click()
  await mother.page.getByRole('button', { name: r.questions.add }).click()
  await mother.page.getByLabel(r.questions.label).fill('Une question')
  await mother.page.getByRole('button', { name: r.questions.save, exact: true }).click()
  if (isNarrow) await mother.page.getByRole('button', { name: r.live.close }).click()
  await expect(host.page.getByRole('button', { name: q.ask.action })).toBeVisible()
  await checkScreen(host.page, `${captures}/15-demander`)
  await host.page.getByRole('button', { name: q.ask.action }).click()
  await expect(host.page.getByText(q.ask.asked)).toBeVisible()
  const question = mother.page.getByRole('dialog', { name: q.consent.title })
  await expect(question).toBeVisible()
  await expect(question).toContainText('30 jours')
  await checkScreen(mother.page, `${captures}/16-accord`)
  await question.getByRole('button', { name: q.consent.refuse }).click()
  await expect(question).toHaveCount(0)
  await expect(host.page.getByText(q.ask.refused)).toBeVisible()
  await expect(mother.page.locator('.call')).toBeVisible()
  await checkScreen(host.page, `${captures}/17-refus`)
  expect(sent).toEqual([expect.objectContaining({ action: 'ask' }), expect.objectContaining({ action: 'refuse' })])
  await Promise.all([host.close(), mother.close()])
})

test('grand groupe : douze mères et leur doula, chacune reçoit image et son', { tag: '@lourd' }, async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium' || test.info().project.name !== 'desktop', 'Une seule fois : treize navigateurs occupent toute la machine')
  test.setTimeout(330_000)
  const { id, doula, mothers } = await makeMeeting('session', { mothers: 12 }), viewport = { width: 1440, height: 900 }, phone = { width: 390, height: 844 }
  const host = await openSeat(browser, doula.client, { viewport }), seats = [host]
  await enter(host.page, `/doula/appel/${id}`)
  for (const [i, { client }] of mothers.entries()) {
    const seat = await openSeat(browser, client, { viewport: i % 2 ? viewport : phone })
    seats.push(seat)
    await enter(seat.page, `/espace/appel/${id}`)
    await expect(host.page.locator('.tile')).toHaveCount(i + 2, { timeout: 20_000 })
  }
  // La doula parle : chacune l'entend
  await host.page.locator('.controls').getByRole('button', { name: r.live.mic, exact: true }).click()
  for (const [i, { page }] of seats.entries()) {
    await expect(page.locator('.tile'), `personne ${i}`).toHaveCount(13)
    await seesVideo(page)
    if (i) await hearsSound(page)
    expect(await countVideoBytes(page), `personne ${i}`).toBeGreaterThan(5000)
  }
  // Une treizième place n'existe pas : une mère d'un autre groupe reste dehors
  const other = await makeMeeting('session')
  expect((await other.mothers[0]!.client.send('POST', '/api/mother/room/enter', { id })).status).toBe(404)
  await checkScreen(host.page, `${captures}/18-grand-groupe-doula`)
  await checkScreen(seats[1]!.page, `${captures}/19-grand-groupe-mere`)
  expect(seats.flatMap(({ errors }) => errors)).toEqual([])
  await Promise.all(seats.map(({ close }) => close()))
})
