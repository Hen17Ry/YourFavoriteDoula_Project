import { randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'
import { createMessage, createOpenCohort, createPlan, createUser, createVisit, db, giveProgram } from '../db/factories'
import { finishSetup, loginDoula, loginMother, loginReviewer } from './client'
import { enterAs, writeArticle, writeProfile } from './contents'
import { findViolations } from './screen'
import { BASE } from './server'
import { expect, test } from './test'

/**
 * Toutes les pages du site, dans le pire des cas : un écran de 320 pixels, un zoom à 200 %, des prénoms et des textes très longs.
 * Une page ajoutée sans être visitée ici fait échouer le dernier test.
 */
const LONG = 'Maximilienne'.repeat(3), WORDS = `${'Une phrase plutôt longue, écrite pour remplir la place. '.repeat(12)}${'Anticonstitutionnellement'.repeat(3)}`
/** Une page par rôle suffit : ses règles ne changent pas d'un navigateur à l'autre. */
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, { project }) => {
  test.skip(project.name !== 'mobile')
  test.setTimeout(240_000)
})

const PAGES = {
  public: ['/', '/reserver', '/signes-alerte', '/charte', '/conditions-de-vente', '/confidentialite', '/mentions-legales', '/connexion', '/inscription', '/connexion/code', '/connexion/lien', '/invitation', '/mon-appel', '/nouvelle-adresse', '/proposition', '/arret-messages', '/paiement-test', '/une-page-qui-n-existe-pas', '/articles/inconnu'],
  mother: ['/espace', '/espace/aide', '/espace/achats', '/espace/compte', '/espace/messages', '/espace/pause', '/espace/rendez-vous', '/espace/rendez-vous/appel', '/espace/appel/:session', '/espace/programme', '/espace/programme/nourrir-bebe', '/espace/carnet', '/espace/carnet/naissance', '/espace/carnet/apres', '/espace/rendez-vous/medicaux', '/espace/rendez-vous/medicaux/:visit', '/espace/feuille/:plan', '/espace/feuille/:visit'],
  doula: ['/doula', '/doula/appel/:session', '/doula/aide', '/doula/groupes', '/doula/messages/reponses', '/doula/agenda/appels', '/doula/mamans', '/doula/mamans/:enrollment', '/doula/carnet/:enrollment', '/doula/compte', '/doula/agenda/horaires', '/doula/groupes/:cohort', '/doula/messages', '/doula/messages/:enrollment', '/doula/profil', '/doula/profil/apercu', '/doula/programme', '/doula/programme/nourrir-bebe', '/doula/agenda'],
  admin: ['/admin', '/admin/aide', '/admin/emails', '/admin/mamans', '/admin/recherche', '/admin/service', '/admin/appels', '/admin/avis', '/admin/compte', '/admin/contenus', '/admin/contenus/:article', '/admin/contenus/:article/apercu', '/admin/doulas', '/admin/doulas/:doula', '/admin/doulas/:doula/arret', '/admin/groupes', '/admin/journal', '/admin/offres', '/admin/programme', '/admin/programme/nourrir-bebe', '/admin/publication', '/admin/reglages', '/admin/doulas/relecteurs', '/admin/ventes', '/admin/ventes/:sale'],
  reviewer: ['/relecture', '/relecture/aide', '/relecture/compte', '/relecture/:article', '/relecture/:article/apercu'],
} as const
/** Demande une session à mi-chemin, ou n'existe qu'avec un contenu publié : son propre test la contrôle. */
const ELSEWHERE = { '/articles': 'contents.spec.ts', '/doulas': 'contents.spec.ts', '/doula/installation': 'invitation.spec.ts', '/connexion/activation': 'login.spec.ts', '/connexion/verification': 'login.spec.ts' }

async function visit(page: Page, paths: readonly string[], ids: Record<string, string> = {}) {
  const problems: string[] = [], links = new Set<string>(), outside = new Set<string>()
  page.on('request', (request) => {
    if (!request.url().startsWith(BASE) && !/^(?:data|blob):/.test(request.url())) outside.add(new URL(request.url()).host)
  })
  page.on('pageerror', error => problems.push(`${page.url()} : erreur ${error.name}`))
  for (const pattern of paths) {
    const path = pattern.replace(/:(\w+)/g, (_, name: string) => ids[name]!)
    await page.setViewportSize({ width: 320, height: 640 })
    const response = await page.goto(path, { waitUntil: 'load' })
    const isMissing = path.includes('existe-pas') || path.endsWith('/inconnu')
    if (response!.status() !== (isMissing ? 404 : 200)) problems.push(`${pattern} : répond ${response!.status()}`)
    if (new URL(page.url()).pathname !== path && !pattern.startsWith('/paiement')) problems.push(`${pattern} : renvoie vers ${new URL(page.url()).pathname}`)
    await page.evaluate(() => document.fonts.ready)
    for (const violation of await findViolations(page)) problems.push(`${pattern} : ${violation}`)
    for (const [width, label] of [[320, '320 px'], [640, 'zoom 200 %']] as const) {
      await page.setViewportSize({ width, height: 640 })
      const wide = await page.evaluate(width => document.documentElement.scrollWidth > width
        ? [...document.querySelectorAll<HTMLElement>('main *, header *, footer *')].filter(e => e.getBoundingClientRect().right > width + 1).slice(-1).map(e => e.outerHTML.slice(0, 120)).join() || 'page'
        : '', width)
      if (wide) problems.push(`${pattern}, ${label} : dépasse, ${wide}`)
    }
    const { text, hrefs } = await page.evaluate(() => ({ text: `${document.title}\n${document.body.innerText}`, hrefs: [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')!) }))
    // Une clé jamais traduite se reconnaît à ses points : « account.data.title »
    for (const key of text.match(/\b[a-z][a-zA-Z]+(?:\.[a-z][a-zA-Z]+)+\b/g) ?? []) if (!/\.(?:com|fr|org|be|ch|ca|jpg|dev|md)$|example/.test(key)) problems.push(`${pattern} : clé ${key}`)
    if (/undefined|\[object|\bNaN\b|\{[a-z]+\}|YourFavourite/i.test(text)) problems.push(`${pattern} : ${text.match(/.{0,30}(?:undefined|\[object|\bNaN\b|\{[a-z]+\}|YourFavourite).{0,30}/i)}`)
    for (const href of hrefs) if (href.startsWith('/') && !href.startsWith('/api/')) links.add(href.split('#')[0]!)
  }
  // La liste des articles n'existe qu'avec un article en ligne ; l'aperçu y renvoie déjà
  links.delete('/articles')
  for (const link of links) {
    const status = link ? (await page.request.get(link, { maxRedirects: 0 })).status() : 200
    if (status >= 400) problems.push(`lien ${link} : ${status}`)
  }
  expect([...outside], 'aucun autre site n\'est appelé').toEqual([])
  expect(problems).toEqual([])
}

test('pages publiques', async ({ page }) => visit(page, PAGES.public))

test('espace de la mère, puis de sa doula', async ({ page, browser, proxy }) => {
  const her = await loginMother(), theirs = await loginDoula(), doulaId = theirs.user.id
  await db.user.updateMany({ where: { id: { in: [her.user.id, doulaId] } }, data: { firstName: LONG } })
  const { enrollment, cohort: ownCohort } = await giveProgram(her.user.id, { doulaId, type: 'GROUP' }), cohort = await createOpenCohort({ doulaId })
  await db.consent.createMany({ data: (['HEALTH_DATA', 'NOTEBOOK'] as const).map(type => ({ userId: her.user.id, type, textVersion: CONSENT_VERSIONS[type], grantedAt: new Date() })) })
  for (const senderId of [her.user.id, doulaId]) await createMessage({ motherId: her.user.id, doulaId, senderId, text: WORDS })
  const plan = await createPlan(her.user.id, WORDS), appointment = await createVisit(her.user.id, WORDS, new Date(Date.now() + 86_400_000))
  await db.notebookShare.createMany({ data: [{ planId: plan.id }, { visitId: appointment.id }].map(item => ({ motherId: her.user.id, doulaId, enrollmentId: enrollment.id, ...item })) })
  await db.discoveryCall.create({ data: { doulaId, firstName: LONG, email: `${'a'.repeat(50)}@example.com`, timezone: 'Europe/Paris', startsAt: new Date(Date.now() + 3 * 86_400_000), endsAt: new Date(Date.now() + 3 * 86_400_000 + 1_200_000) } })
  const { id: session } = await db.cohortSession.findFirstOrThrow({ where: { cohortId: ownCohort!.id }, orderBy: { startsAt: 'asc' } })
  await writeProfile(theirs.client, { intro: WORDS })
  await enterAs(page, her.client)
  await visit(page, PAGES.mother, { plan: plan.id, visit: appointment.id, session })
  const other = await browser.newPage({ proxy, baseURL: BASE, ignoreHTTPSErrors: true })
  await enterAs(other, theirs.client)
  await visit(other, PAGES.doula, { enrollment: enrollment.id, cohort: cohort.id, session })
  await other.close()
})

test('administration, puis relecture', async ({ page, browser, proxy }) => {
  const admin = (await loginDoula('ADMIN')).client, article = await writeArticle(admin, `${LONG} et un titre long`), doula = await loginDoula(), reader = await loginReviewer()
  // Deux doulas au même prénom, très long : leur adresse s'ajoute, et la ligne tient quand même
  const twin = await createUser('DOULA')
  await finishSetup(twin.id)
  await db.user.updateMany({ where: { id: { in: [doula.user.id, twin.id] } }, data: { firstName: LONG } })
  expect((await admin.send('POST', '/api/contents/submit', { id: article })).status).toBe(200)
  const call = await db.discoveryCall.create({ data: { doulaId: doula.user.id, firstName: LONG, email: `${randomUUID()}@example.com`, timezone: 'Europe/Paris', status: 'COMPLETED', startsAt: new Date(Date.now() - 86_400_000), endsAt: new Date(Date.now() - 85_200_000) } })
  const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'INDIVIDUAL', priceCents: 49000, translations: { create: { locale: 'FR', name: LONG, description: WORDS } } } })
  const sale = await db.proposal.create({ data: { callId: call.id, callDoulaId: doula.user.id, offerId: offer.id, priceCents: 49000, currency: 'EUR', installmentCount: 1, includedAppointments: 5, accessMonths: 6, expiresAt: new Date(Date.now() + 86_400_000) } })
  await enterAs(page, admin)
  await visit(page, PAGES.admin, { article, doula: doula.user.id, sale: sale.id })
  const other = await browser.newPage({ proxy, baseURL: BASE, ignoreHTTPSErrors: true })
  await enterAs(other, reader.client)
  await visit(other, PAGES.reviewer, { article })
  await other.close()
})

test('aucune page n\'est oubliée', async () => {
  const files = (await readdir('app/pages', { recursive: true })).filter(file => file.endsWith('.vue')).map(file => `/${file.replace(/(?:\/?index)?\.vue$/, '')}`)
  const known = [...Object.values(PAGES).flat(), ...Object.keys(ELSEWHERE)], isDynamic = (part: string) => part.startsWith('[')
  const missing = files.filter((file) => {
    if (file === '/[...slug]') return false
    const shape = new RegExp(`^${file.split('/').map(part => isDynamic(part) ? '[^/]+' : part).join('/')}$`)
    return !known.some(path => shape.test(path))
  })
  expect(missing).toEqual([])
})
