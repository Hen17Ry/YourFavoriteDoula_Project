import { mkdir, readdir } from 'node:fs/promises'
import fr from '../texts'
import appel from '../../i18n/pages/appel.fr.json' with { type: 'json' }
import { db } from '../db/factories'
import { BASE } from './client'
import { enter, makeMeeting, openSeat } from './room'
import { checkScreen } from './screen'
import { expect, test } from './test'

/** Un vrai enregistrement, court, avec le vrai service : « pnpm recording:test ». Les écrans, eux, passent avec les autres dans room.spec.ts. */
const folder = process.env.TEST_RECORDING_DIR, r = appel.room.recording
test.skip(!folder, 'Demande le service d\'enregistrement : pnpm recording:test')
test.beforeAll(() => mkdir('design/captures/salle', { recursive: true }))
const allow = (recordingEnabledAt: Date | null) => db.setting.upsert({ where: { id: 1 }, create: { id: 1, recordingEnabledAt }, update: { recordingEnabledAt } })
test.afterAll(() => allow(null))

test('demandé, accepté, arrêté, écouté par les deux, effacé par la mère', async ({ browser, viewport }) => {
  test.setTimeout(240_000)
  await allow(new Date())
  const { id, doula, mothers } = await makeMeeting('appointment'), host = await openSeat(browser, doula.client, { viewport }), mother = await openSeat(browser, mothers[0]!.client, { viewport })
  await enter(host.page, `/doula/appel/${id}`)
  await enter(mother.page, `/espace/appel/${id}`)
  await expect(host.page.locator('.tile.big')).toHaveCount(1, { timeout: 20_000 })
  await host.page.getByRole('button', { name: r.ask.action }).click()
  const question = mother.page.getByRole('dialog', { name: r.consent.title })
  await expect(question).toBeVisible()
  await checkScreen(mother.page, 'design/captures/salle/20-accord')
  await question.getByRole('button', { name: r.consent.accept }).click()
  for (const { page } of [host, mother]) await expect(page.getByText(r.on, { exact: true })).toBeVisible({ timeout: 20_000 })
  await checkScreen(mother.page, 'design/captures/salle/21-voyant')
  await host.page.waitForTimeout(8000)
  expect(await db.recording.findFirstOrThrow({ where: { motherId: mothers[0]!.user.id } })).toMatchObject({ state: 'RUNNING' })
  await mother.page.getByRole('button', { name: r.stop, exact: true }).click()
  for (const { page } of [host, mother]) await expect(page.getByText(appel.room.live.notRecorded)).toBeVisible({ timeout: 30_000 })
  // Le worker chiffre, puis efface l'original
  const read = () => db.recording.findFirstOrThrow({ where: { motherId: mothers[0]!.user.id } })
  await expect.poll(async () => (await read()).state, { timeout: 60_000 }).toBe('READY')
  const { size, id: recordingId } = await read()
  expect(size).toBeGreaterThan(20_000)
  expect(await readdir(folder!)).toEqual([])
  for (const { client } of [mothers[0]!, doula]) {
    const answer = await fetch(`${BASE.replace('https://localhost:3443', 'http://127.0.0.1:3100')}/api/recordings/file?id=${recordingId}`, { headers: { cookie: `__Host-session=${client.session}`, range: 'bytes=0-9' } })
    expect([answer.status, answer.headers.get('content-range')]).toEqual([206, `bytes 0-9/${size}`])
  }
  await mother.page.goto('/espace/rendez-vous', { waitUntil: 'networkidle' })
  const audio = mother.page.locator('audio')
  await audio.evaluate((element: HTMLAudioElement) => new Promise((resolve, reject) => {
    element.addEventListener('loadedmetadata', resolve)
    element.addEventListener('error', () => reject(new Error(String(element.error?.code))))
    element.load()
    element.preload = 'auto'
  }))
  const seconds = await audio.evaluate((element: HTMLAudioElement) => element.duration)
  console.log(`Enregistrement réel : ${seconds.toFixed(1)} s, ${size} octets`)
  expect(seconds).toBeGreaterThan(5)
  await checkScreen(mother.page, 'design/captures/salle/22-enregistrements')
  await mother.page.getByRole('button', { name: new RegExp(`^${fr.recordings.remove} : `) }).click()
  await mother.page.getByRole('button', { name: fr.recordings.removeSure }).click()
  await expect(mother.page.getByText(fr.recordings.removed)).toBeVisible()
  expect(await db.recording.count({ where: { id: recordingId } })).toBe(0)
  expect([...host.errors, ...mother.errors]).toEqual([])
  await Promise.all([host.close(), mother.close()])
})
