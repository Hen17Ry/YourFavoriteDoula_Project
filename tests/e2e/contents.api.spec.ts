import { FILE_RULES } from '../../shared/utils/content-fields'
import { db } from '../db/factories'
import { age, loginDoula, loginMother, loginReviewer, raw } from './client'
import { flatPhoto, publish, publishAll, putPart, save, sendImage, writeArticle } from './contents'
import { expect, test } from './test'

test.describe.configure({ timeout: 90_000 })

test('compte d\'administrateur volé : ni script, ni publication de santé sans relecture, ni action sensible sans preuve récente', async () => {
  const { client, user } = await loginDoula('ADMIN'), id = await writeArticle(client, 'Article volé')
  const { revision, body } = (await client.send('GET', `/api/contents/detail?id=${id}`)).data as { revision: number, body: Record<string, unknown> }
  const put = (change: object) => client.send('PUT', '/api/contents/save', { id, revision, body: { ...body, ...change } })
  for (const change of [
    { body: [{ kind: 'link', text: 'x', href: 'javascript:alert(1)' }] }, { body: [{ kind: 'link', text: 'x', href: 'http://example.com' }] }, { body: [{ kind: 'html', text: '<script>' }] },
    { sources: [{ name: 'x', url: 'javascript:alert(1)' }] }, { image: { file: '../../etc/passwd', alt: 'x', width: 1, height: 1 } }, { state: 'APPROVED' },
  ]) expect((await put(change)).status, JSON.stringify(change)).toBe(400)

  // Un brouillon ne se publie pas, un texte envoyé non plus, et il ne peut pas l'approuver lui-même
  expect((await publish(client, id)).data.data?.code).toBe('not-approved')
  expect((await client.send('POST', '/api/contents/submit', { id })).status).toBe(200)
  const { submittedId } = await db.content.findUniqueOrThrow({ where: { id } })
  expect((await client.send('POST', '/api/reviewer/decide', { id, versionId: submittedId, decision: 'APPROVED', note: '' })).status).toBe(403)
  expect((await publish(client, id)).data.data?.code).toBe('not-approved')

  await age(client.session!)
  for (const [path, data] of [
    ['/api/admin/contents/publish', { id, versionId: submittedId }], ['/api/admin/contents/unpublish', { id }], ['/api/admin/reviewers/invite', { firstName: 'Ami', email: 'ami@example.com', domain: 'HEALTH' }],
  ] as const) expect((await client.send('POST', path, data)).data.data?.code, path).toBe('recent-login')
  // Il invite un complice : tous les administrateurs l'apprennent, et sa parole ne vaut rien avant un jour
  expect(await db.accountNotice.count({ where: { userId: user.id, kind: 'REVIEWER_ADDED' } })).toBe(0)
})

test('relecteur : son domaine, les textes envoyés, et rien d\'autre du site', async () => {
  const admin = (await loginDoula('ADMIN')).client, id = await writeArticle(admin, 'Pour la santé'), legal = (await loginReviewer('LEGAL')).client, health = (await loginReviewer()).client
  expect((await health.send('GET', `/api/reviewer/content?id=${id}`)).status).toBe(404)
  await admin.send('POST', '/api/contents/submit', { id })
  expect((await health.send('GET', `/api/reviewer/content?id=${id}`)).status).toBe(200)
  expect((await legal.send('GET', `/api/reviewer/content?id=${id}`)).status).toBe(404)
  expect((await legal.send('GET', `/api/contents/preview?id=${id}`)).status).toBe(404)
  for (const path of ['/api/admin/calls', '/api/admin/contents', '/api/doula/clients', '/api/mother/overview', '/api/admin/reviewers']) expect((await health.send('GET', path)).status, path).toBeGreaterThanOrEqual(403)
  expect((await health.send('PUT', '/api/contents/save', { id, revision: 0, body: {} })).status).toBe(403)
})

test('fichiers : trop gros, déguisé, d\'un autre compte, et jamais lisible avant publication', async () => {
  const admin = (await loginDoula('ADMIN')).client, id = await writeArticle(admin, 'Fichiers'), mother = (await loginMother()).client, reviewer = (await loginReviewer()).client
  expect((await admin.send('POST', '/api/files/start', { contentId: id, kind: 'IMAGE', size: FILE_RULES.IMAGE.max + 1, label: 'x.jpg' })).status).toBe(413)
  const fake = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'.padEnd(300))
  const { id: file } = (await admin.send('POST', '/api/files/start', { contentId: id, kind: 'IMAGE', size: fake.length, label: 'photo.jpg' })).data as { id: string }
  expect(await putPart(mother, file, fake)).toBe(403)
  expect(await putPart(admin, file, fake)).toBe(200)
  expect((await admin.send('POST', '/api/files/finish', { id: file })).data.data?.code).toBe('type')

  const { image } = ((await admin.send('GET', `/api/contents/detail?id=${id}`)).data as { body: { image: { file: string } } }).body
  const { assetId } = await db.contentFile.findUniqueOrThrow({ where: { id: image.file } })
  expect((await raw(`/medias/${assetId}-480.webp`)).status, 'adresse devinée avant publication').toBe(404)
  expect((await raw(`/api/files/preview?id=${image.file}`)).status).toBe(401)
  await publishAll(admin, reviewer, [id])
  const shown = await raw(`/medias/${assetId}-480.webp`)
  expect([shown.status, shown.headers.get('content-type'), shown.headers.get('x-content-type-options')]).toEqual([200, 'image/webp', 'nosniff'])
  for (const path of [`/medias/${assetId}.webp`, `/medias/..%2Fnumeros-approuves.json`, `/medias/${assetId}-9999.webp`, '/fichiers/numeros-approuves.json']) expect((await raw(path)).status, path).toBe(404)

  // Retiré : la page et l'image partent aussitôt, sans attendre
  const { slug } = await db.content.findUniqueOrThrow({ where: { id } })
  expect((await raw(`/articles/${slug}`)).status).toBe(200)
  await admin.send('POST', '/api/admin/contents/unpublish', { id })
  expect((await raw(`/articles/${slug}`)).status).toBe(404)
  expect((await raw(`/medias/${assetId}-480.webp`)).status).toBe(404)
})

test('un script écrit dans un article sort comme du texte', async () => {
  const admin = (await loginDoula('ADMIN')).client, reviewer = (await loginReviewer()).client, id = await writeArticle(admin, 'Balises'), script = '<script>alert(1)</script>'
  await save(admin, id, { excerpt: script, body: [{ kind: 'text', text: `${script}<img src=x onerror=alert(1)>` }, { kind: 'title', text: '</script><script>alert(2)</script>' }] })
  await publishAll(admin, reviewer, [id])
  const { slug } = await db.content.findUniqueOrThrow({ where: { id } }), { body } = await raw(`/articles/${slug}`)
  expect(body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  expect(body).not.toMatch(/<script>alert|<img src=x/)
  await admin.send('POST', '/api/admin/contents/unpublish', { id })
})

test('un accord de photo retiré fait disparaître le profil et le portrait aussitôt', async () => {
  const doula = await loginDoula(), admin = (await loginDoula('ADMIN')).client
  const { id } = (await doula.client.send('GET', '/api/doula/profile')).data as { id: string }
  await save(doula.client, id, { portrait: await sendImage(doula.client, id, await flatPhoto()), intro: 'Texte de test.', path: 'Texte de test.', languages: ['fr'], love: 'Texte de test.' })
  expect((await doula.client.send('POST', '/api/contents/submit', { id })).status).toBe(200)
  expect((await publish(admin, id)).data.data?.code).toBe('photo')
  await doula.client.send('PUT', '/api/doula/profile/photo', { agreed: true })
  // Renvoyé pendant que l'administrateur le lit : la version qu'il a sous les yeux n'est plus la bonne
  const { submittedId: read } = await db.content.findUniqueOrThrow({ where: { id } })
  await save(doula.client, id, { intro: 'Un texte que personne n\'a lu.' })
  expect((await doula.client.send('POST', '/api/contents/submit', { id })).status).toBe(200)
  expect((await admin.send('POST', '/api/admin/contents/publish', { id, versionId: read })).data.data?.code).toBe('changed')
  await publishAll(admin, null, [id])
  const list = async () => JSON.parse((await raw('/api/content/doulas')).body) as { id: string, portrait: { file: string } }[]
  const mine = (await list()).find(profile => profile.id === doula.user.id)!
  expect((await raw(`/medias/${mine.portrait.file}-480.webp`)).status).toBe(200)
  await doula.client.send('PUT', '/api/doula/profile/photo', { agreed: false })
  expect((await list()).some(profile => profile.id === doula.user.id)).toBe(false)
  expect((await raw(`/medias/${mine.portrait.file}-480.webp`)).status).toBe(404)
})
