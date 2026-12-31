import { expect } from '@playwright/test'
import appel from '../../i18n/pages/appel.fr.json' with { type: 'json' }
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { db, createUser } from '../db/factories'
import type { Client } from './client'
import { BASE, loginDoula, loginMother } from './client'
import { startTunnel } from './test'

const MINUTE = 60_000
/** Minutes entières : la base refuse les autres. */
const at = (minutes: number) => new Date(Math.floor(Date.now() / MINUTE) * MINUTE + minutes * MINUTE)

/** Une mère et sa doula, avec un moment qui a lieu maintenant. */
export async function makeMeeting(kind: 'call' | 'appointment' | 'session', { start = -5, mothers: count = 1, status = 'ACTIVE' as 'ACTIVE' | 'SUSPENDED' } = {}) {
  const doula = await loginDoula()
  await db.user.update({ where: { id: doula.user.id }, data: { firstName: 'Awa', timezone: 'Europe/Paris' } })
  await db.doulaCalendar.updateMany({ where: { doulaId: doula.user.id }, data: { meetingUrl: 'https://visio.example.com/secours' } })
  const mothers: { client: Client, user: { id: string, email: string } }[] = []
  for (let i = 0; i < count; i++) {
    const mother = await loginMother()
    await db.user.update({ where: { id: mother.user.id }, data: { firstName: ['Julie', 'Nina', 'Sarah', 'Lina', 'Maya', 'Inès', 'Rose', 'Léa', 'Anna', 'Zoé', 'Eva', 'Mila'][i]!, timezone: 'Europe/Paris' } })
    mothers.push(mother)
  }
  const [startsAt, endsAt] = [at(start), at(start + (kind === 'call' ? 30 : 90))]
  if (kind === 'call') {
    const { id } = await db.discoveryCall.create({ data: { doulaId: doula.user.id, userId: mothers[0]!.user.id, email: mothers[0]!.user.email, firstName: 'Julie', timezone: 'Europe/Paris', startsAt, endsAt } })
    return { id, doula, mothers }
  }
  const offer = await db.offer.create({ data: { slug: crypto.randomUUID(), type: kind === 'session' ? 'GROUP' : 'INDIVIDUAL', priceCents: 14900, includedAppointments: kind === 'session' ? 0 : 5, translations: { create: { locale: 'FR', name: 'Accompagnement', description: 'Test' } } } })
  const access = { offerId: offer.id, doulaId: doula.user.id, status, startsAt: at(-1440), endsAt: at(90 * 1440) }
  if (kind === 'appointment') {
    const enrollment = await db.enrollment.create({ data: { ...access, userId: mothers[0]!.user.id, includedAppointments: 5 } })
    const { id } = await db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula.user.id, startsAt, endsAt } })
    return { id, doula, mothers }
  }
  const cohort = await db.cohort.create({ data: { offerId: offer.id, doulaId: doula.user.id, name: 'Groupe du mardi', capacity: 12, startsAt, endsAt, sessions: { create: { position: 1, title: 'Séance 1', startsAt, endsAt, meetingUrl: 'https://visio.example.com/secours' } } }, include: { sessions: true } })
  await db.enrollment.createMany({ data: mothers.map(({ user }) => ({ ...access, userId: user.id, cohortId: cohort.id })) })
  return { id: cohort.sessions[0]!.id, doula, mothers }
}
export const makeStranger = (role: 'MOTHER' | 'DOULA') => createUser(role)

/** Un navigateur à part pour chaque personne, avec sa propre connexion et sa propre adresse IP. */
export async function openSeat(browser: Browser, client: Client, options: Parameters<Browser['newContext']>[0] = {}) {
  const tunnel = await startTunnel()
  const context = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', proxy: tunnel.proxy, ...options })
  await context.addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await context.addInitScript(watchConnections)
  const page = await context.newPage(), errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => /Content Security Policy|Permissions policy/i.test(message.text()) && errors.push(message.text()))
  return { page, context, errors, cut: tunnel.cut, restore: tunnel.restore, close: () => close(context, tunnel.stop) }
}
async function close(context: BrowserContext, stop: () => void) {
  await context.close()
  stop()
}
/** Vrai quand cette page reçoit vraiment des images : le compteur avance. */
export const seesVideo = (page: Page, selector = '.tile:not(.me) video') => page.waitForFunction(selector => [...document.querySelectorAll<HTMLVideoElement>(selector)].some(video => video.videoWidth > 0 && video.currentTime > 0.3), selector, { timeout: 15_000 })
/** Garde les connexions de la page, pour mesurer ce qu'elle reçoit vraiment. */
function watchConnections() {
  const list: RTCPeerConnection[] = []
  Object.assign(window, { connections: list })
  const Real = window.RTCPeerConnection as typeof RTCPeerConnection | undefined
  if (Real) window.RTCPeerConnection = class extends Real {
    constructor(...args: ConstructorParameters<typeof RTCPeerConnection>) {
      super(...args)
      list.push(this)
    }
  }
}
/** Octets d'image reçus en deux secondes. */
export const countVideoBytes = (page: Page) => page.evaluate(async () => {
  const read = async () => {
    let total = 0
    for (const connection of (window as unknown as { connections: RTCPeerConnection[] }).connections) {
      if (connection.connectionState === 'closed') continue
      for (const row of (await connection.getStats()).values() as Iterable<{ type: string, kind?: string, bytesReceived?: number }>) if (row.type === 'inbound-rtp' && row.kind === 'video') total += row.bytesReceived ?? 0
    }
    return total
  }
  const before = await read()
  await new Promise(resolve => setTimeout(resolve, 2000))
  return Math.max(0, await read() - before)
})
/** Vrai quand un son arrive : la piste est lue. */
export const hearsSound = (page: Page) => page.waitForFunction(() => [...document.querySelectorAll('audio')].some(audio => !audio.paused && audio.currentTime > 0.3), undefined, { timeout: 15_000 })

/** Entre dans la salle, comme une personne. */
export async function enter(page: Page, path: string, name = appel.room.enter.camera) {
  await page.goto(path, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name }).click()
  await expect(page.locator('.call')).toBeVisible({ timeout: 20_000 })
}
