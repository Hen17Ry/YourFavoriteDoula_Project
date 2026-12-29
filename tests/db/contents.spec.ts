import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createArticle, ensureProfile, listVersions, readContent, removeArticle, resolveComment, restoreVersion, saveDraft, submitContent } from '../../server/utils/contents/drafts'
import type { Writer } from '../../server/utils/contents/drafts'
import { forgetLibrary, isPublicImage, readAlert, readArticle, readArticles, readDoulas, readLanding, readLegal, readTermsVersions } from '../../server/utils/contents/published'
import { readPreview } from '../../server/utils/contents/preview'
import { findOldReviews, remindOldReviews } from '../../server/utils/contents/reminders'
import { addComment, askAgain, decideReview, listReviews, markTraining, publishContent, readReview, returnProfile, saveReviewer, unpublishContent } from '../../server/utils/contents/review'
import { prepareContents, submitCodeTexts } from '../../server/utils/contents/start'
import { listContents, listTasks, readPublication } from '../../server/utils/contents/tasks'
import { eraseAbandoned, findPreview, finishUpload, readUpload, startUpload, writePart } from '../../server/utils/files/uploads'
import type { Body, FileKind } from '../../shared/utils/content-fields'
import { PART_SIZE } from '../../shared/utils/content-fields'
import { disableReviewer } from '../../server/utils/reviewers'
import { createUser, db, disconnect, redis } from './factories'

const DAY = 86_400_000, now = new Date(), old = new Date(now.getTime() - 40 * DAY)
let folder = ''
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'fichiers-test-'))
  process.env.FILES_DIR = folder
  await prepareContents(db)
})
afterAll(disconnect)

const staff = async (role: 'ADMIN' | 'DOULA'): Promise<Writer> => ({ userId: (await createUser(role)).id, role })
async function createReviewer(domain: 'HEALTH' | 'LEGAL' = 'HEALTH', joinedAt: Date | null = old) {
  const { id } = await db.user.create({ data: { email: `${randomUUID()}@example.com`, firstName: 'Relectrice', role: 'REVIEWER', staffStatus: 'ACTIVE', country: 'FR', timezone: 'Europe/Paris' } })
  await db.reviewer.create({ data: { userId: id, domains: [domain], joinedAt, publicName: 'Test Relectrice', title: 'personne de test', showNameAt: old } })
  return id
}
const photo = (width = 800, height = 600) => sharp({ create: { width, height, channels: 3, background: '#f4c6cf' } }).jpeg().withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 0/1' } }).toBuffer()
async function upload(actor: Writer, contentId: string, kind: FileKind, data: Buffer) {
  const started = await startUpload(db, actor, { contentId, kind, size: data.length, label: 'essai' })
  if (started.status !== 'started') throw new Error(started.status)
  for (let at = 0; at < data.length; at += PART_SIZE) await writePart(db, actor, started.id, at, data.subarray(at, at + PART_SIZE))
  return { id: started.id, result: await finishUpload(db, actor, started.id) }
}
const write = async (actor: Writer, id: string, change: Body) => {
  const { revision, body } = (await readContent(db, actor, id))!
  return saveDraft(db, actor, id, revision, { ...body, ...change })
}
/** Un article complet, prêt à relire. */
async function createReady(actor: Writer, title = `Article ${randomUUID().slice(0, 8)}`) {
  const id = await createArticle(db, actor, title), { result } = await upload(actor, id, 'IMAGE', await photo())
  if (result.status !== 'ready') throw new Error(result.status)
  await write(actor, id, {
    excerpt: 'Deux phrases de test.', author: 'Awa', image: { file: result.file.id, alt: 'Un aplat rose', width: result.file.width!, height: result.file.height! },
    body: [{ kind: 'title', text: 'Une partie' }, { kind: 'text', text: 'Une phrase.' }], sources: [{ name: 'Source de test', url: 'https://www.sante.fr/' }],
  })
  return id
}
const submit = async (actor: Writer, id: string) => {
  expect(await submitContent(db, actor, id)).toEqual({ status: 'done' })
  return (await db.content.findUniqueOrThrow({ where: { id } })).submittedId!
}
const approve = (reviewer: string, id: string, versionId: string, at = now) => decideReview(db, reviewer, id, { versionId, decision: 'APPROVED', note: '' }, at)
/** Met en ligne la dernière version envoyée, comme un administrateur dont la page est à jour. */
const publish = async (adminId: string, id: string, at?: Date) => publishContent(db, adminId, id, (await db.content.findUniqueOrThrow({ where: { id } })).submittedId ?? randomUUID(), at)
async function putOnline(admin: Writer, reviewer: string, id: string) {
  expect(await approve(reviewer, id, await submit(admin, id))).toBe('done')
  expect(await publish(admin.userId, id)).toBe('done')
  forgetLibrary()
}
const read = async (id: string) => {
  forgetLibrary()
  const { slug } = await db.content.findUniqueOrThrow({ where: { id } })
  return readArticle(db, slug!)
}

describe('un contenu, du brouillon à la publication', () => {
  it('article : écrit, relu, publié, modifié, retiré, puis remis', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), id = await createReady(admin)
    expect(await publish(admin.userId, id)).toBe('not-approved')
    const version = await submit(admin, id)
    expect(await publish(admin.userId, id)).toBe('not-approved')
    expect(await approve(reviewer, id, version)).toBe('done')
    expect(await read(id)).toBeNull()
    expect(await publish(admin.userId, id)).toBe('done')
    expect(await read(id)).toMatchObject({ author: 'Awa', review: { name: 'Test Relectrice, personne de test' }, body: [{ kind: 'title' }, { text: 'Une phrase.' }] })

    // Une virgule : l'ancienne version reste en ligne, et la nouvelle attend une relecture
    await write(admin, id, { body: [{ kind: 'text', text: 'Une phrase, changée.' }] })
    expect(await publish(admin.userId, id)).toBe('not-approved')
    expect((await read(id))!.body).toHaveLength(2)
    const second = await submit(admin, id)
    expect(second).not.toBe(version)
    expect(await publish(admin.userId, id)).toBe('not-approved')
    expect(await approve(reviewer, id, version), 'l\'ancienne version ne s\'approuve plus').toBe('changed')
    expect(await approve(reviewer, id, second)).toBe('done')
    expect(await publish(admin.userId, id)).toBe('done')
    expect((await read(id))!.body).toEqual([{ kind: 'text', text: 'Une phrase, changée.' }])

    expect(await unpublishContent(db, admin.userId, id)).toBe('done')
    expect(await read(id)).toBeNull()
    expect(await publish(admin.userId, id), 'la même version approuvée revient sans nouvelle relecture').toBe('done')
    expect(await read(id)).not.toBeNull()

    // Retour en arrière : c'est un brouillon, le site ne bouge pas
    expect(await restoreVersion(db, admin, id, version)).toBe(true)
    expect((await readContent(db, admin, id))!.body.body).toHaveLength(2)
    expect((await read(id))!.body).toHaveLength(1)
    expect((await listVersions(db, admin, id))!.filter(({ isOnline }) => isOnline)).toHaveLength(1)
    const journal = await db.adminEvent.findMany({ where: { targetId: id }, orderBy: { id: 'asc' }, select: { action: true } })
    expect(journal.map(({ action }) => action)).toEqual(['content_approved', 'content_published', 'content_approved', 'content_published', 'content_unpublished', 'content_published'])
  })

  it('module et semaine : la version publiée est recopiée là où le programme la lit', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer()
    const weekly = await db.content.findUniqueOrThrow({ where: { key: 'weekly:POSTPARTUM-13' } })
    await write(admin, weekly.id, { title: 'Titre du circuit', body: 'Un corps.', action: 'Un geste.' })
    await putOnline(admin, reviewer, weekly.id)
    const find = () => db.weeklyMessageTranslation.findFirstOrThrow({ where: { weeklyMessage: { stage: 'POSTPARTUM', week: 13 } } })
    expect(await find()).toMatchObject({ title: 'Titre du circuit', reviewerName: 'Test Relectrice, personne de test' })
    await saveReviewer(db, reviewer, { publicName: 'Test Relectrice', title: 'personne de test', showsName: false })
    expect((await find()).reviewerName, 'accord retiré : le nom part aussitôt').toBe('une personne soignante')
    expect(await unpublishContent(db, admin.userId, weekly.id)).toBe('done')
    expect((await find()).publishedAt).toBeNull()

    const module = await db.content.findFirstOrThrow({ where: { kind: 'MODULE', position: 5 } })
    expect(await submitContent(db, admin, module.id)).not.toEqual({ status: 'done' })
  })

  it('une page légale demande un juriste, et porte sa version sur la vente', async () => {
    const admin = await staff('ADMIN'), health = await createReviewer(), legal = await createReviewer('LEGAL')
    forgetLibrary()
    expect(await readTermsVersions(db), 'les textes déjà acceptés gardent leur numéro').toEqual({ terms: 'vente-2', charter: 'charte-1' })
    const { id } = await db.content.findUniqueOrThrow({ where: { key: 'legal:charte' } })
    await write(admin, id, { lead: 'Une phrase de test, pour la charte.', body: [{ kind: 'title', text: 'Partie' }, { kind: 'text', text: 'Un texte.' }, { kind: 'auto', name: 'role' }] })
    const version = await submit(admin, id)
    expect(await approve(health, id, version)).toBe('unknown')
    expect(await readReview(db, health, id)).toBeNull()
    expect(await approve(legal, id, version)).toBe('done')
    expect(await publish(admin.userId, id)).toBe('done')
    forgetLibrary()
    expect(await readLegal(db, 'legal:charte')).toMatchObject({ isDraft: false, review: { name: 'Test Relectrice, personne de test' } })
    expect((await readTermsVersions(db))!.charter).not.toBe('charte-1')
  })
})

describe('personne ne contourne la relecture', () => {
  it('ni l\'auteur, même d\'une virgule et il y a longtemps, ni un administrateur, ni la base directement', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), id = await createReady(admin)
    // Un compte devenu relecteur après avoir écrit
    await db.content.update({ where: { id }, data: { authorIds: { push: reviewer } } })
    const version = await submit(admin, id)
    expect(await approve(reviewer, id, version)).toBe('author')
    await expect(approve(admin.userId, id, version)).rejects.toThrow()
    // L'administrateur écrit lui-même l'approbation dans la base : elle ne compte pas
    await expect(db.$transaction(async (tx) => {
      await tx.contentReview.create({ data: { versionId: version, reviewerId: admin.userId, decision: 'APPROVED', note: '', reviewerName: 'x', reviewerTitle: 'x' } })
      await tx.content.update({ where: { id }, data: { state: 'APPROVED', publishedId: version, publishedAt: now, firstOnlineAt: now } })
    })).rejects.toThrow()
    await expect(db.content.update({ where: { id }, data: { state: 'APPROVED', publishedId: version, publishedAt: now, firstOnlineAt: now } })).rejects.toThrow()
    await expect(db.contentVersion.update({ where: { id: version }, data: { body: {} } })).rejects.toThrow()
  })

  it('un relecteur invité à l\'instant peut lire, mais rien ne se publie sur sa parole avant un jour', async () => {
    const admin = await staff('ADMIN'), fresh = await createReviewer('HEALTH', now), id = await createReady(admin)
    expect(await approve(fresh, id, await submit(admin, id))).toBe('done')
    expect(await publish(admin.userId, id)).toBe('new-reviewer')
    expect((await listTasks(db, [])).find(({ href }) => href?.endsWith(id))?.detail).toContain('moins d’un jour')
    expect(await publish(admin.userId, id, new Date(now.getTime() + DAY + 1))).toBe('done')
  })

  it('un relecteur arrêté : ce qui n\'est pas encore en ligne repart en relecture, le reste ne bouge pas', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), waiting = await createReady(admin), online = await createReady(admin)
    expect(await approve(reviewer, waiting, await submit(admin, waiting))).toBe('done')
    await putOnline(admin, reviewer, online)
    expect(await disableReviewer(db, redis, admin.userId, reviewer)).toBe(true)
    const stateOf = async (id: string) => (await db.content.findUniqueOrThrow({ where: { id } })).state
    expect([await stateOf(waiting), await stateOf(online)]).toEqual(['TO_REVIEW', 'APPROVED'])
    expect(await publish(admin.userId, waiting)).toBe('not-approved')
    // Même remis à la main dans l'état approuvé
    await db.content.update({ where: { id: waiting }, data: { state: 'APPROVED' } })
    expect(await publish(admin.userId, waiting)).toBe('not-approved')
    // Retiré, il ne revient pas sans une nouvelle relecture
    expect(await unpublishContent(db, admin.userId, online)).toBe('done')
    expect(await stateOf(online)).toBe('TO_REVIEW')
  })

  it('un relecteur arrivé à l\'instant ne remplace pas le nom d\'une approbation valable, ni ne valide un texte du code', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), fresh = await createReviewer('HEALTH', now), id = await createReady(admin)
    await saveReviewer(db, reviewer, { publicName: 'Ancienne', title: 'personne de test', showsName: true })
    await saveReviewer(db, fresh, { publicName: 'Nouvelle', title: 'personne de test', showsName: true })
    await putOnline(admin, reviewer, id)
    expect(await askAgain(db, id)).toBe(true)
    const { slug, submittedId } = await db.content.findUniqueOrThrow({ where: { id } })
    expect(await approve(fresh, id, submittedId!, new Date(now.getTime() + 1000))).toBe('done')
    forgetLibrary()
    expect(JSON.stringify(await readArticle(db, slug!))).toContain('Ancienne')
    expect(JSON.stringify(await readArticle(db, slug!))).not.toContain('Nouvelle')

    const fixed = await db.content.findUniqueOrThrow({ where: { key: 'fixed:pause' } })
    expect(await approve(fresh, fixed.id, fixed.submittedId!)).toBe('done')
    const isOnline = async (at = now) => (await listContents(db, at)).find(({ key }) => key === 'fixed:pause')!.isOnline
    expect(await isOnline()).toBe(false)
    expect(await isOnline(new Date(now.getTime() + DAY + 1))).toBe(true)
    await disableReviewer(db, redis, admin.userId, fresh)
    expect(await isOnline(new Date(now.getTime() + DAY + 1)), 'arrêté avant la fin du délai : sa parole n\'a jamais compté').toBe(false)
    expect((await db.content.findUniqueOrThrow({ where: { id } })).state, 'relu par lui, déjà en ligne : à relire').toBe('TO_REVIEW')
    // Même remis à la main dans l'état approuvé, un mois plus tard
    await db.content.update({ where: { id: fixed.id }, data: { state: 'APPROVED' } })
    expect(await isOnline(new Date(now.getTime() + 30 * DAY))).toBe(false)
  })

  it('un texte du code arrive seul chez le relecteur, et y revient dès qu\'une phrase change', async () => {
    const reviewer = await createReviewer(), where = { key: 'fixed:pause' }, before = await db.content.findUniqueOrThrow({ where })
    expect((await listReviews(db, reviewer)).todo.concat((await listReviews(db, reviewer)).done).some(({ key }) => key === where.key)).toBe(true)
    expect(await submitCodeTexts(db), 'rien de changé : rien ne repart').toBe(0)
    await db.content.update({ where, data: { state: 'TO_REVIEW' } })
    expect(await approve(reviewer, before.id, before.submittedId!)).toBe('done')
    // Comme si la version relue venait d'un ancien code
    const old = await db.contentVersion.create({ data: { contentId: before.id, number: 900, body: { texts: ['Une ancienne phrase.'] }, hash: 'f'.repeat(64) } })
    await db.content.update({ where, data: { submittedId: old.id } })
    expect(await submitCodeTexts(db)).toBe(1)
    const after = await db.content.findUniqueOrThrow({ where })
    expect(after.state).toBe('TO_REVIEW')
    expect(after.submittedId).not.toBe(old.id)
  })

  it('une remarque, une correction demandée, puis l\'approbation', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), id = await createReady(admin), version = await submit(admin, id)
    const decide = (decision: 'APPROVED' | 'CHANGES', note = '') => decideReview(db, reviewer, id, { versionId: version, decision, note })
    expect(await decide('CHANGES'), 'sans explication, la correction ne sert à rien').toBe('reason')
    expect(await addComment(db, reviewer, id, { versionId: version, field: 'body', quote: 'Une phrase.', text: 'À préciser.' })).toBe(true)
    expect(await addComment(db, reviewer, id, { versionId: version, field: 'inconnu', quote: '', text: 'x' })).toBe(false)
    expect(await decide('CHANGES')).toBe('done')
    const content = (await readContent(db, admin, id))!
    expect(content).toMatchObject({ state: 'CHANGES', comments: [{ quote: 'Une phrase.', isDone: false }] })
    expect(await resolveComment(db, admin, content.comments[0]!.id, true)).toBe(true)
    expect(await decide('APPROVED'), 'il faut un nouvel envoi').toBe('changed')
  })

  it('un relecteur ne voit que les textes envoyés, de son domaine', async () => {
    const admin = await staff('ADMIN'), health = await createReviewer(), legal = await createReviewer('LEGAL'), id = await createReady(admin)
    const ids = async (who: string) => (await listReviews(db, who)).todo.map(line => line.id)
    expect(await ids(health)).not.toContain(id)
    await submit(admin, id)
    expect(await ids(health)).toContain(id)
    expect(await ids(legal)).not.toContain(id)
    expect((await readReview(db, health, id))!.canDecide).toBe(true)
  })

  it('une relecture de plus d\'un an est rappelée une fois par mois, et le texte reste en ligne', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), id = await createReady(admin), year = new Date(now.getTime() + 366 * DAY)
    await putOnline(admin, reviewer, id)
    expect(await findOldReviews(db, now)).not.toContain(id)
    expect(await findOldReviews(db, year)).toContain(id)
    const count = () => db.accountNotice.count({ where: { userId: reviewer, kind: 'REVIEW_OLD' } })
    await remindOldReviews(db, year)
    await remindOldReviews(db, new Date(year.getTime() + DAY))
    expect(await count()).toBe(1)
    expect(await askAgain(db, id)).toBe(true)
    expect(await read(id)).not.toBeNull()
    const { submittedId } = await db.content.findUniqueOrThrow({ where: { id } })
    expect(await approve(reviewer, id, submittedId!, year)).toBe('done')
    expect(await findOldReviews(db, year)).not.toContain(id)
  })
})

describe('deux personnes sur le même texte', () => {
  it('la seconde est prévenue, rien n\'est écrasé, et une réponse perdue n\'est pas un désaccord', async () => {
    const first = await staff('ADMIN'), second = await staff('ADMIN'), id = await createReady(first)
    const { revision, body } = (await readContent(db, first, id))!
    const [a, b] = [{ ...body, excerpt: 'Texte de la première.' }, { ...body, excerpt: 'Texte de la seconde.' }]
    expect(await saveDraft(db, first, id, revision, a)).toMatchObject({ status: 'saved', revision: revision + 1 })
    expect(await saveDraft(db, first, id, revision, a), 'le même envoi, une seconde fois').toMatchObject({ status: 'saved' })
    expect(await saveDraft(db, second, id, revision, b)).toMatchObject({ status: 'conflict', by: 'Test', draft: { excerpt: 'Texte de la première.' } })
    expect(await saveDraft(db, second, id, revision + 1, b)).toMatchObject({ status: 'saved' })
    // Le texte de la première reste dans l'historique
    const versions = await db.contentVersion.findMany({ where: { contentId: id }, select: { body: true } })
    expect(versions.map(version => (version.body as Body).excerpt)).toContain('Texte de la première.')
    const results = await Promise.all(Array.from({ length: 6 }, (_, n) => saveDraft(db, first, id, revision + 2, { ...body, excerpt: `Essai ${n}` })))
    expect(results.filter(({ status }) => status === 'saved')).toHaveLength(1)
  })

  it('une doula n\'écrit que son profil ; un administrateur n\'écrit pas à sa place', async () => {
    const admin = await staff('ADMIN'), doula = await staff('DOULA'), other = await staff('DOULA'), profile = await ensureProfile(db, doula.userId), article = await createReady(admin)
    expect(await readContent(db, doula, article)).toBeNull()
    expect(await readContent(db, other, profile)).toBeNull()
    expect((await saveDraft(db, admin, profile, 0, {})).status).toBe('unknown')
    expect(await readContent(db, admin, profile)).toMatchObject({ canWrite: false })
  })
})

describe('profils', () => {
  it('photo, justificatif et vérification : rien ne s\'affiche sans eux, et une doula arrêtée disparaît', async () => {
    const admin = await staff('ADMIN'), doula = await staff('DOULA'), id = await ensureProfile(db, doula.userId)
    const { result } = await upload(doula, id, 'IMAGE', await photo(900, 1200))
    if (result.status !== 'ready') throw new Error(result.status)
    const portrait = { file: result.file.id, alt: 'Un aplat rose', width: result.file.width!, height: result.file.height! }
    await write(doula, id, { portrait, intro: 'Je suis sage-femme.', path: 'Un parcours.', training: 'Une formation de test.', languages: ['es', 'fr'], love: 'Écouter.' })
    await submit(doula, id)
    const mine = async () => {
      forgetLibrary()
      return (await readDoulas(db)).find(row => row.id === doula.userId)
    }
    expect(await findPreview(db, admin, result.file.id, 480), 'il doit voir ce qu\'il vérifie').not.toBeNull()
    expect(await findPreview(db, await staff('DOULA'), result.file.id, 480)).toBeNull()
    expect(await publish(admin.userId, id)).toBe('photo')
    await db.doulaProfile.update({ where: { doulaId: doula.userId }, data: { photoAgreedAt: now } })
    expect(await publish(admin.userId, id), 'un titre médical sans justificatif').toBe('medical')
    expect(await returnProfile(db, admin.userId, id, 'Retire ce titre.')).toBe(true)
    await write(doula, id, { intro: 'Je suis doula.' })
    const read = await submit(doula, id)
    await write(doula, id, { intro: 'Je suis doula, et ceci n\'a été lu par personne.' })
    const unread = await submit(doula, id)
    expect(await publishContent(db, admin.userId, id, read), 'renvoyé pendant que l\'administrateur lisait').toBe('changed')
    await write(doula, id, { intro: 'Je suis doula.' })
    const version = await submit(doula, id)
    expect(unread).not.toBe(version)
    expect(await publish(admin.userId, id)).toBe('done')
    expect(await mine()).toMatchObject({ training: null, languages: ['fr', 'es'], intro: 'Je suis doula.' })
    expect(await markTraining(db, admin.userId, id, version, true)).toBe(true)
    expect((await mine())!.training).toBe('Une formation de test.')
    expect(await isPublicImage(db, (await mine())!.portrait.file)).toBe(true)

    const file = (await mine())!.portrait.file
    await db.doulaProfile.update({ where: { doulaId: doula.userId }, data: { photoAgreedAt: null } })
    expect(await mine()).toBeUndefined()
    expect(await isPublicImage(db, file), 'accord retiré : l\'image ne se lit plus').toBe(false)
    await db.doulaProfile.update({ where: { doulaId: doula.userId }, data: { photoAgreedAt: now } })
    expect(await mine()).toBeDefined()
    await db.user.update({ where: { id: doula.userId }, data: { staffStatus: 'DISABLED' } })
    expect(await mine()).toBeUndefined()
  })
})

describe('fichiers', () => {
  it('une coupure reprend au bon endroit, et l\'image perd tout ce qu\'elle cachait', async () => {
    const admin = await staff('ADMIN'), other = await staff('DOULA'), id = await createArticle(db, admin, 'Fichiers'), data = await photo(2400, 1800)
    expect(data.includes('GPS') || (await sharp(data).metadata()).exif).toBeTruthy()
    const started = await startUpload(db, admin, { contentId: id, kind: 'IMAGE', size: data.length, label: 'x' })
    if (started.status !== 'started') throw new Error(started.status)
    const half = Math.floor(data.length / 2)
    await writePart(db, admin, started.id, 0, data.subarray(0, half))
    expect(await finishUpload(db, admin, started.id)).toEqual({ status: 'partial' })
    expect(await readUpload(db, admin, started.id)).toMatchObject({ received: half })
    expect(await writePart(db, admin, started.id, half + 10, data.subarray(half + 10)), 'un trou est refusé').toEqual({ received: half })
    // Le même morceau deux fois, puis la suite
    await writePart(db, admin, started.id, 0, data.subarray(0, half))
    await writePart(db, admin, started.id, half, data.subarray(half))
    expect(await writePart(db, other, started.id, 0, data)).toBeNull()
    expect(await finishUpload(db, admin, started.id)).toMatchObject({ status: 'ready', file: { width: 1600, height: 1200 } })
    const { assetId } = await db.contentFile.findUniqueOrThrow({ where: { id: started.id } })
    const names = (await readdir(folder)).filter(name => name.startsWith(assetId)).sort()
    expect(names).toEqual([`${assetId}-1600.webp`, `${assetId}-480.webp`, `${assetId}-960.webp`])
    for (const name of names) {
      const { exif, xmp, iptc, icc, format } = await sharp(await readFile(join(folder, name))).metadata()
      expect({ exif, xmp, iptc, icc, format }).toEqual({ exif: undefined, xmp: undefined, iptc: undefined, icc: undefined, format: 'webp' })
    }
  })

  it.each([
    ['un SVG', 'IMAGE', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'.padEnd(200), 'type'],
    ['une page HTML', 'IMAGE', '<!doctype html><script>alert(1)</script>'.padEnd(200), 'type'],
    ['une page HTML pour une vidéo', 'VIDEO', '<!doctype html><script>alert(1)</script>'.padEnd(200), 'type'],
    ['un faux JPEG', 'IMAGE', '\xFF\xD8\xFF\xE0 pas une image'.padEnd(200), 'image'],
    ['un PDF avec un script', 'SHEET', '%PDF-1.7\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n%%EOF', 'pdf'],
    ['un PDF au nom déguisé', 'SHEET', '%PDF-1.7\n1 0 obj << /S /J#61vaScript >> endobj\n%%EOF', 'pdf'],
  ] as const)('%s est refusé et effacé', async (_, kind, text, status) => {
    const admin = await staff('ADMIN'), id = (await db.content.findFirstOrThrow({ where: { kind: 'MODULE', position: 4 } })).id
    const before = (await readdir(folder)).length, sent = await upload(admin, id, kind, Buffer.from(text, 'latin1'))
    expect(sent.result).toEqual({ status })
    expect(await db.contentFile.count({ where: { id: sent.id } })).toBe(0)
    expect((await readdir(folder)).length).toBe(before)
  })

  it('un morceau envoyé pendant le contrôle ne change pas le fichier contrôlé', async () => {
    const admin = await staff('ADMIN'), id = await createArticle(db, admin, 'Course'), good = Buffer.from(`%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n${' '.repeat(200_000)}\n%%EOF`)
    const started = await startUpload(db, admin, { contentId: id, kind: 'SHEET', size: good.length, label: 'fiche.pdf' })
    if (started.status !== 'started') throw new Error(started.status)
    await writePart(db, admin, started.id, 0, good)
    const bad = Buffer.from('%PDF-1.7\n1 0 obj << /S /JavaScript >> endobj')
    const [result] = await Promise.all([finishUpload(db, admin, started.id), ...Array.from({ length: 12 }, () => writePart(db, admin, started.id, 0, bad).catch(() => null))])
    const { assetId } = await db.contentFile.findUnique({ where: { id: started.id } }) ?? { assetId: '' }
    // Selon l'ordre : refusé, incomplet, ou le bon fichier. Jamais le mauvais.
    if (result.status === 'ready') expect(await readFile(join(folder, `${assetId}.pdf`), 'latin1')).not.toContain('JavaScript')
    else expect(['pdf', 'partial', 'type']).toContain(result.status)
    if (result.status === 'ready') expect(await writePart(db, admin, started.id, 0, bad)).toBeNull()
  })

  it('un fichier ne grossit jamais au-delà de la taille annoncée', async () => {
    const admin = await staff('ADMIN'), id = await createArticle(db, admin, 'Trop gros')
    const started = await startUpload(db, admin, { contentId: id, kind: 'IMAGE', size: 1000, label: 'x' })
    if (started.status !== 'started') throw new Error(started.status)
    await writePart(db, admin, started.id, 0, Buffer.alloc(5000)).catch(() => null)
    expect((await readUpload(db, admin, started.id))?.received ?? 0).toBeLessThanOrEqual(1000)
  })

  it('l\'aperçu suit les droits du texte, et un envoi abandonné s\'efface', async () => {
    const admin = await staff('ADMIN'), doula = await staff('DOULA'), health = await createReviewer(), id = await createReady(admin)
    const { id: file } = await db.contentFile.findFirstOrThrow({ where: { contentId: id } }), reviewer: Writer = { userId: health, role: 'REVIEWER' }
    expect(await findPreview(db, admin, file, 480)).toMatchObject({ type: 'image/webp' })
    expect(await findPreview(db, doula, file, 480)).toBeNull()
    expect(await findPreview(db, reviewer, file, 480), 'pas encore envoyé').toBeNull()
    expect(await readPreview(db, reviewer, id)).toBeNull()
    expect(await readPreview(db, doula, id)).toBeNull()
    await submit(admin, id)
    expect(await findPreview(db, reviewer, file, 480)).not.toBeNull()
    // Un relecteur lit la version envoyée, pas le brouillon d'après, ni l'image qu'on vient d'y ajouter
    const { result } = await upload(admin, id, 'IMAGE', await photo(1200, 800))
    if (result.status !== 'ready') throw new Error(result.status)
    expect(await findPreview(db, admin, result.file.id, 480)).not.toBeNull()
    expect(await findPreview(db, reviewer, result.file.id, 480), 'jamais envoyée en relecture').toBeNull()
    await write(admin, id, { excerpt: 'Écrit après l\'envoi.' })
    expect((await readPreview(db, admin, id))!.article!.excerpt).toBe('Écrit après l\'envoi.')
    expect((await readPreview(db, reviewer, id))!.article!.excerpt).toBe('Deux phrases de test.')
    const started = await startUpload(db, admin, { contentId: id, kind: 'IMAGE', size: 500, label: 'x' })
    if (started.status !== 'started') throw new Error(started.status)
    await writePart(db, admin, started.id, 0, Buffer.alloc(100))
    await eraseAbandoned(db, new Date(now.getTime() + 2 * DAY))
    expect(await readUpload(db, admin, started.id)).toBeNull()
  })
})

describe('site et « Avant de publier »', () => {
  it('trois articles au moins pour l\'accueil ; un article jamais publié s\'efface', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), ids: string[] = []
    for (let n = 0; n < 3; n++) {
      ids.push(await createReady(admin))
      await putOnline(admin, reviewer, ids[n]!)
    }
    expect((await readArticles(db)).length).toBeGreaterThanOrEqual(3)
    expect((await readLanding(db)).articles).toHaveLength(3)
    expect(await removeArticle(db, ids[0]!)).toBe(false)
    // Un brouillon déjà envoyé, avec sa version figée et son image : tout part
    const draft = await createReady(admin), { assetId } = await db.contentFile.findFirstOrThrow({ where: { contentId: draft } })
    await submit(admin, draft)
    expect((await readdir(folder)).some(name => name.startsWith(assetId!))).toBe(true)
    expect(await removeArticle(db, draft)).toBe(true)
    expect((await readdir(folder)).some(name => name.startsWith(assetId!))).toBe(false)
    expect(await db.contentVersion.count({ where: { contentId: draft } })).toBe(0)
  })

  it('chaque contenu a un nom, un état et une personne qui doit agir', async () => {
    const { tasks, progress, isReady } = await readPublication(db, [{ where: 'i18n/locales/fr.json, test' }])
    expect(isReady).toBe(false)
    expect(progress).toMatchObject({ modules: { total: 6 }, weekly: { total: 27 } })
    expect(tasks.filter(({ group }) => group === 'modules').length + progress.modules.done).toBeGreaterThanOrEqual(6)
    for (const task of tasks) expect(task.name && task.detail && !/\{|undefined/.test(task.name + task.detail), JSON.stringify(task)).toBeTruthy()
    expect(tasks.map(({ detail }) => detail)).toContain('Texte à compléter dans le code\u00A0: i18n/locales/fr.json, test')
    for (const line of await listContents(db)) expect(line.name, line.key).not.toMatch(/^\w+:|undefined/)
  })

  it('les numéros d\'urgence : toujours lisibles, jamais vides, et la dernière version approuvée en cas de panne', async () => {
    const admin = await staff('ADMIN'), reviewer = await createReviewer(), { id } = await db.content.findUniqueOrThrow({ where: { key: 'alert:signes' } })
    forgetLibrary()
    expect(await readAlert(db)).toMatchObject({ review: null, page: { countries: expect.arrayContaining([expect.objectContaining({ id: 'fr' })]) } })
    const { body } = (await readContent(db, admin, id))!, numbers = body.numbers as { country: string, number: string }[]
    // Un numéro vidé : ni envoi, ni publication
    await write(admin, id, { numbers: numbers.map((row, n) => n ? row : { ...row, number: '', tel: '' }) })
    expect(await submitContent(db, admin, id)).toMatchObject({ status: 'incomplete', fields: ['numbers'] })
    // « À VALIDER » dans une ligne d'écoute : pas d'envoi non plus
    await write(admin, id, { numbers, lead: 'Une phrase relue pour le test.' })
    expect(await submitContent(db, admin, id)).toEqual({ status: 'draft', fields: ['numbers'] })
    await write(admin, id, { numbers: numbers.map(row => ({ ...row, text: 'Une ligne de test.' })) })
    await putOnline(admin, reviewer, id)
    expect(await readAlert(db)).toMatchObject({ review: { name: 'Test Relectrice, personne de test' }, page: { lead: 'Une phrase relue pour le test.' } })
    expect(await unpublishContent(db, admin.userId, id)).toBe('needed')
    // La base ne répond plus : la mémoire suffit
    const broken = { content: { findMany: () => Promise.reject(new Error('panne')) } } as unknown as typeof db
    forgetLibrary()
    expect((await readAlert(broken)).page.lead).toBe('Une phrase relue pour le test.')
    // Le serveur vient de démarrer, sans base : la copie du disque
    expect(JSON.parse(await readFile(join(folder, 'numeros-approuves.json'), 'utf8')).alert.body.lead).toBe('Une phrase relue pour le test.')
  })
})
