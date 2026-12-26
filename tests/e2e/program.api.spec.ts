import { MODULE_SLUGS } from '../../shared/utils/program'
import { createUser, db, ensureModules, giveProgram } from '../db/factories'
import { Client, loginDoula, loginMother } from './client'
import { startServer } from './server'
import { expect, test } from './test'

const DAY = 86_400_000, [first, second, third] = MODULE_SLUGS as [string, string, string]
type Person = { client: Client }
const get = ({ client }: Person, path: string, headers?: Record<string, string>) => client.send('GET', path, undefined, headers)
const source = async (person: Person, slug: string, kind = 'video') => ((await get(person, `/api/program/media?slug=${slug}&kind=${kind}`)).data as unknown as { sources: { src: string }[] }).sources[0]!.src
const DOORS = (slug: string) => [`/api/program/media?slug=${slug}&kind=video`, `/api/program/media?slug=${slug}&kind=audio`, `/api/program/sheet?slug=${slug}`, `/api/program/captions?slug=${slug}`]
/** Aucune porte ne s'ouvre, et rien du contenu n'en sort. */
async function expectClosed(person: Person, slug: string) {
  for (const path of DOORS(slug)) {
    const { status, data } = await get(person, path)
    expect(status, path).toBe(403)
    expect(JSON.stringify(data), path).not.toMatch(/token=|WEBVTT|demo/)
  }
  for (const path of [`/api/program/module?slug=${slug}`, `/espace/programme/${slug}`, '/api/program', '/espace']) expect(JSON.stringify((await get(person, path)).data), path).not.toMatch(/token=|Ce texte est un exemple|Trois fenêtres|petite chose à faire/)
  for (const [method, path, body] of [['PUT', 'progress', { slug, kind: 'video', position: 3, age: 0 }], ['POST', 'done', { slug, done: true }]] as const) expect((await person.client.send(method, `/api/mother/program/${path}`, body)).status, path).toBe(403)
}

test('sans payer, suspendue, expirée, trop tôt ou dans un autre groupe : tout reste fermé', async () => {
  await ensureModules()
  const none = await loginMother()
  await expectClosed(none, first)
  for (const options of [{ status: 'SUSPENDED' as const }, { startsAt: new Date(Date.now() - 90 * DAY), endsAt: new Date(Date.now() - 1000) }, { includesProgram: false }]) {
    const person = await loginMother()
    await giveProgram(person.user.id, options)
    await expectClosed(person, first)
  }
  const early = await loginMother()
  await giveProgram(early.user.id, { type: 'GROUP', firstSession: new Date(Date.now() - 6 * DAY) })
  expect((await get(early, DOORS(second)[0]!)).status).toBe(200)
  await expectClosed(early, third)
  // Sans compte
  for (const path of [...DOORS(first), '/api/program', `/api/program/module?slug=${first}`]) expect((await get({ client: new Client() }, path)).status, path).toBe(401)
})

test('adresse d\'un fichier : copiée, modifiée, expirée ou gardée après une coupure', async () => {
  const owner = await loginMother(), friend = await loginMother(), doula = await loginDoula()
  const { enrollment } = await giveProgram(owner.user.id)
  await giveProgram(friend.user.id)
  const address = await source(owner, first)
  const range = { range: 'bytes=0-99' }
  const good = await get(owner, address, range)
  expect([good.status, good.headers.get('content-range')?.split('/')[0], good.headers.get('cache-control')]).toEqual([206, 'bytes 0-99', 'no-store'])
  // L'amie a payé aussi : l'adresse ne marche quand même pas pour elle
  for (const person of [friend, doula]) expect((await get(person, address, range)).status).toBe(404)
  expect((await get({ client: new Client() }, address, range)).status).toBe(401)
  const token = address.split('token=')[1]!, [payload, signature] = token.split('.') as [string, string]
  const parts = JSON.parse(Buffer.from(payload, 'base64url').toString()) as unknown[]
  const forge = (index: number, value: unknown) => `/api/program/file?token=${Buffer.from(JSON.stringify(parts.map((part, i) => i === index ? value : part))).toString('base64url')}.${signature}`
  for (const path of [forge(0, second), forge(2, '../.env'), forge(3, 1), forge(4, 9e15)]) expect((await get(owner, path, range)).status, path).toBe(404)
  for (const path of ['/api/program/file', '/api/program/file?token=x', `${address}&userId=${owner.user.id}`]) expect((await get(owner, path)).status, path).toBe(404)
  for (const path of ['/media-local/demo-360.webm', '/demo-360.webm', '/_nuxt/media-local/demo.mp3']) expect((await get(owner, path)).status, path).toBe(404)
  // Suspendue pendant la lecture : le morceau suivant ne vient pas
  await db.enrollment.update({ where: { id: enrollment.id }, data: { status: 'SUSPENDED' } })
  expect((await get(owner, address, range)).status).toBe(403)
  // La fiche passe par la même vérification
  const sheet = await get(friend, `/api/program/sheet?slug=${first}`)
  expect(sheet.status).toBe(302)
  expect((await get(friend, sheet.headers.get('location')!)).headers.get('content-disposition')).toBe('attachment; filename="fiche-1.pdf"')
  expect((await get(owner, sheet.headers.get('location')!)).status).toBe(404)
})

test('la progression ne sort que pour sa mère', async () => {
  const mother = await loginMother(), doula = await loginDoula(), admin = await loginDoula('ADMIN')
  const { enrollment, cohort } = await giveProgram(mother.user.id, { type: 'GROUP', firstSession: new Date(Date.now() - 6 * DAY), doulaId: doula.user.id })
  const save = (body: object) => mother.client.send('PUT', '/api/mother/program/progress', { slug: first, kind: 'video', position: 7, age: 0, ...body })
  expect((await save({})).status).toBe(200)
  for (const bad of [{ position: -1 }, { position: 1.5 }, { position: 1e9 }, { age: -1 }, { kind: 'sheet' }, { slug: '../x' }, { userId: doula.user.id }]) expect((await save(bad)).status, JSON.stringify(bad)).toBe(400)
  expect((await mother.client.send('POST', '/api/mother/program/done', { slug: first, done: true })).status).toBe(200)
  // « age » trop grand ou module inconnu
  expect((await save({ slug: 'inconnu' })).status).toBe(404)

  for (const person of [doula, admin]) {
    for (const id of [mother.user.id, enrollment.id]) for (const path of [`/api/program?userId=${id}`, `/api/program/module?slug=${first}&userId=${id}`]) {
      const { status, data } = await get(person, path)
      // Un identifiant ajouté est ignoré ou refusé : jamais suivi
      expect([200, 404], path).toContain(status)
      expect(JSON.stringify(data), path).not.toMatch(/"(?:isDone|isStarted)":true/)
    }
    const { data } = await get(person, '/api/program')
    expect((data as unknown as { modules: { isStarted: boolean, isDone: boolean }[] }).modules.some(({ isStarted, isDone }) => isStarted || isDone)).toBe(false)
    expect((await person.client.send('PUT', '/api/mother/program/progress', { slug: first, kind: 'video', position: 7, age: 0 })).status).toBe(403)
  }
  for (const [person, path] of [[doula, `/api/doula/clients/detail?id=${enrollment.id}`], [doula, `/api/doula/cohorts/detail?id=${cohort!.id}`], [doula, `/doula/clientes/${enrollment.id}`], [admin, '/api/admin/overview'], [admin, '/api/admin/program']] as const) {
    const { status, data } = await get(person, path)
    expect(status, path).toBe(200)
    expect(JSON.stringify(data), path).not.toMatch(/videoPosition|textPart|completedAt|isDone|isStarted/)
  }
  // Les totaux : des multiples de cinq, ou rien
  const { data } = await get(admin, '/api/admin/program')
  for (const number of JSON.stringify(data).match(/"(?:started|done)":(\d+)/g) ?? []) expect(Number(number.split(':')[1]) % 5).toBe(0)
})

test('sur un vrai site : ni module non relu, ni fichier local', async () => {
  const mother = await loginMother(), doula = await loginDoula()
  await giveProgram(mother.user.id)
  const address = await source(mother, first)
  const { url, stop } = await startServer(3105, { APP_URL: 'https://exemple.fr' })
  try {
    for (const person of [mother, doula]) {
      const visitor = new Client(url)
      visitor.cookies = person.client.cookies
      const { status, data } = await visitor.send('GET', '/api/program')
      expect(status).toBe(200)
      expect(JSON.stringify(data)).not.toContain('VALIDER')
      expect((data as unknown as { modules: { room: string }[] }).modules.map(({ room }) => room)).toEqual(Array(6).fill('preparing'))
      for (const path of DOORS(first)) expect((await visitor.send('GET', path)).status, path).toBe(403)
      expect((await visitor.send('GET', address)).status).toBe(404)
    }
  }
  finally {
    stop()
  }
  await expect(startServer(3106, { APP_URL: 'https://exemple.fr', MEDIA_PROVIDER: 'local' })).rejects.toThrow(/MEDIA_PROVIDER/)
})

test('un texte piégé dans un module s\'affiche, sans jamais s\'exécuter', async ({ browser }) => {
  const mother = await loginMother()
  await giveProgram(mother.user.id)
  const trap = await createTrap()
  try {
    const context = await browser.newContext({ ignoreHTTPSErrors: true })
    await context.addCookies([{ name: '__Host-session', value: mother.client.session!, url: 'https://localhost:3443', secure: true, httpOnly: true, sameSite: 'Lax' }])
    const page = await context.newPage()
    await page.goto(`https://localhost:3443/espace/programme/${trap.slug}`, { waitUntil: 'networkidle' })
    await expect(page.locator('h1')).toHaveText('<img src=x onerror=window.hit=1>')
    expect(await page.locator('main').evaluate(main => main.querySelectorAll('script, img[src="x"], iframe, a[href^="javascript"]').length)).toBe(0)
    expect(await page.evaluate(() => 'hit' in window)).toBe(false)
    await context.close()
  }
  finally {
    await trap.restore()
  }
})
/** Le dernier module, remis comme avant à la fin. */
async function createTrap() {
  const slug = 'emotions-et-entourage', where = { module: { slug } }
  await createUser()
  const { title, summary, body, transcript } = await db.moduleTranslation.findFirstOrThrow({ where })
  const bad = '</p><script>window.hit=1</script><iframe src=javascript:window.hit=1></iframe> [x](javascript:window.hit=1)'
  await db.moduleTranslation.updateMany({ where, data: { title: '<img src=x onerror=window.hit=1>', summary: bad, body: `## ${bad}\n${bad}\n- ${bad}`, transcript: bad } })
  return { slug, restore: () => db.moduleTranslation.updateMany({ where, data: { title, summary, body, transcript } }) }
}
