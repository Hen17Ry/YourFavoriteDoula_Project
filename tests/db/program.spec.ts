import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { buildExport } from '../../server/utils/export'
import { listCohortOpenings, readLeadDays, saveLeadDays } from '../../server/utils/module-openings'
import { pauseJourney, resumeJourney } from '../../server/utils/pause'
import { markModule, openModule, readModule, readProgram, savePosition } from '../../server/utils/program'
import { readTotals } from '../../server/utils/program-totals'
import { MODULE_SLUGS } from '../../shared/utils/program'
import { createUser, db, disconnect, ensureModules, giveProgram, redis } from './factories'

afterAll(disconnect)
let ids: Awaited<ReturnType<typeof ensureModules>>
beforeAll(async () => {
  ids = await ensureModules()
})

const DAY = 86_400_000, DRAFTS = { showDrafts: true }
const inDays = (days: number) => new Date(Date.now() + days * DAY)
const reader = (userId: string) => ({ userId, role: 'MOTHER' as const })
const look = async (userId: string, slug: string = MODULE_SLUGS[0]!, options = DRAFTS) => {
  const opened = await openModule(db, reader(userId), slug, options)
  return opened?.status === 'locked' ? opened.reason : opened?.status ?? null
}
const rooms = async (userId: string) => (await readProgram(db, reader(userId), DRAFTS)).modules.map(({ room }) => room)

describe('accès au programme', () => {
  it('sans achat, offre sans programme, suspendue, terminée, expirée', async () => {
    const none = await createUser()
    expect(await look(none.id)).toBe('none')
    expect((await readProgram(db, reader(none.id), DRAFTS)).modules.every(({ summary }) => summary === null)).toBe(true)
    for (const [options, expected] of [
      [{ includesProgram: false }, 'none'], [{ status: 'SUSPENDED' }, 'suspended'], [{ status: 'ENDED' }, 'ended'],
      [{ startsAt: inDays(-90), endsAt: inDays(-1) }, 'ended'], [{ status: 'SUSPENDED', startsAt: inDays(-90), endsAt: inDays(-1) }, 'ended'], [{}, 'open'],
    ] as const) {
      const { id } = await createUser()
      await giveProgram(id, options)
      expect(await look(id), JSON.stringify(options)).toBe(expected)
      expect((await readProgram(db, reader(id), DRAFTS)).state).toBe(expected === 'open' ? 'active' : expected)
      if (expected !== 'open') expect(await rooms(id)).toEqual(Array(6).fill('closed'))
    }
    expect(await look(none.id, 'inconnu')).toBeNull()
  })

  it('en pause : aucun module ne s\'ouvre, même demandé sans passer par la page ; tout revient à la reprise', async () => {
    const { id } = await createUser()
    await giveProgram(id)
    await pauseJourney(db, id, true)
    expect(await look(id)).toBe('paused')
    expect(await readProgram(db, reader(id), DRAFTS)).toMatchObject({ state: 'paused', today: null })
    expect(await rooms(id)).toEqual(Array(6).fill('closed'))
    await resumeJourney(db, id)
    expect(await look(id)).toBe('open')
  })

  it('une suspension se voit à la demande suivante, et se répare de la même façon', async () => {
    const { id } = await createUser(), { enrollment } = await giveProgram(id)
    for (const [status, expected] of [['SUSPENDED', 'suspended'], ['ACTIVE', 'open'], ['ENDED', 'ended']] as const) {
      await db.enrollment.update({ where: { id: enrollment.id }, data: { status } })
      expect(await look(id)).toBe(expected)
    }
  })

  it('groupe : les modules s\'ouvrent un par un ; un autre groupe n\'ouvre rien ici', async () => {
    const [nina, awa] = [await createUser(), await createUser()]
    await giveProgram(nina.id, { type: 'GROUP', firstSession: inDays(-6) })
    await giveProgram(awa.id, { type: 'GROUP', firstSession: inDays(30) })
    expect(await rooms(nina.id)).toEqual(['open', 'open', 'soon', 'soon', 'soon', 'soon'])
    expect(await rooms(awa.id)).toEqual(Array(6).fill('soon'))
    expect(await look(awa.id, MODULE_SLUGS[1])).toBe('soon')
    const program = await readProgram(db, reader(nina.id), DRAFTS)
    expect(program.modules[2]!.opensAt!.getTime()).toBeGreaterThan(Date.now())
    expect(program.modules.map(({ summary }) => summary !== null)).toEqual([true, true, false, false, false, false])
    // Les deux accès d'une même mère : le plus tôt des deux, et l'expiration de l'un ne ferme pas l'autre
    await giveProgram(awa.id, { type: 'GROUP', firstSession: inDays(-6) })
    expect((await rooms(awa.id)).slice(0, 3)).toEqual(['open', 'open', 'soon'])
    await giveProgram(awa.id, { startsAt: inDays(-90), endsAt: inDays(-1) })
    expect((await rooms(awa.id)).slice(0, 3)).toEqual(['open', 'open', 'soon'])
  })

  it('un module non relu ne sort pas d\'un vrai site, même pour l\'équipe', async () => {
    const { id } = await createUser(), doula = await createUser('DOULA')
    await giveProgram(id)
    expect(await look(id, MODULE_SLUGS[0], { showDrafts: false })).toBe('preparing')
    expect(await openModule(db, { userId: doula.id, role: 'DOULA' }, MODULE_SLUGS[0]!, { showDrafts: false })).toMatchObject({ status: 'locked', reason: 'preparing' })
    const program = await readProgram(db, reader(id), { showDrafts: false })
    expect(program.state).toBe('waiting')
    expect(JSON.stringify(program)).not.toContain('VALIDER')
  })
})

describe('progression', () => {
  it('deux appareils : la position la plus récente l\'emporte, pas la dernière arrivée', async () => {
    const { id } = await createUser(), moduleId = ids.get('nourrir-bebe')!
    await giveProgram(id)
    const save = (position: number, seconds: number, kind: 'video' | 'audio' | 'text' = 'video') => savePosition(db, id, moduleId, { kind, position, recordedAt: new Date(Date.UTC(2027, 0, 1) + seconds * 1000) })
    await Promise.all([save(10, 1), save(40, 3), save(20, 2), save(2, 9, 'text')])
    await save(5, 0)
    const row = await db.moduleProgress.findFirstOrThrow({ where: { userId: id } })
    expect([row.videoPositionSeconds, row.textPart, row.audioPositionSeconds]).toEqual([40, 2, 0])
    const opened = await openModule(db, reader(id), 'nourrir-bebe', DRAFTS)
    if (opened?.status !== 'open') throw new Error('fermé')
    expect((await readModule(db, reader(id), opened, true)).progress).toMatchObject({ video: 40, text: 2, last: 'text', isDone: false })
    await markModule(db, id, moduleId, true)
    await markModule(db, id, moduleId, false)
    expect((await readModule(db, reader(id), opened, true)).progress).toMatchObject({ video: 40, isDone: false })
  })

  it('la doula et l\'administrateur n\'y trouvent rien ; l\'administrateur voit des totaux par cinq', async () => {
    const moduleId = ids.get('place-du-partenaire')!, mothers = await Promise.all([1, 2, 3, 4].map(() => createUser()))
    const total = async () => (await readTotals(db)).find(({ slug }) => slug === 'place-du-partenaire')!
    const before = await db.moduleProgress.count({ where: { moduleId, completedAt: { not: null } } })
    expect(before).toBe(0)
    for (const { id } of mothers) await markModule(db, id, moduleId, true)
    expect(await total()).toMatchObject({ started: null, done: null })
    for (let i = 0; i < 2; i++) await markModule(db, (await createUser()).id, moduleId, true)
    expect(await total()).toMatchObject({ started: 5, done: 5 })
    const program = await readProgram(db, { userId: mothers[0]!.id, role: 'ADMIN' }, DRAFTS)
    expect(program.modules.some(({ isDone, isStarted }) => isDone || isStarted)).toBe(false)
  })

  it('export et suppression du compte : la progression est comprise', async () => {
    const { id } = await createUser()
    await savePosition(db, id, ids.get('nourrir-bebe')!, { kind: 'audio', position: 77, recordedAt: new Date() })
    expect(JSON.stringify(await buildExport(db, id, []))).toMatch(/77/)
    await deleteAccount(db, redis, id)
    expect(await db.moduleProgress.count({ where: { userId: id } })).toBe(0)
  })
})

it('délai d\'ouverture : enregistré, journalisé, sans refermer un module ouvert', async () => {
  const admin = await createUser('ADMIN'), { id } = await createUser(), initial = await readLeadDays(db)
  const { cohort } = await giveProgram(id, { type: 'GROUP', firstSession: inDays(5) })
  const sessions = await db.cohortSession.findMany({ where: { cohortId: cohort!.id }, orderBy: { startsAt: 'asc' }, include: { dates: true } })
  const list = () => listCohortOpenings(db, { startsAt: cohort!.startsAt, sessions }, 'Europe/Paris')
  expect((await list()).map(({ isOpen }) => isOpen)).toEqual(Array(6).fill(false))
  await saveLeadDays(db, admin.id, 14)
  const opened = (await list()).map(({ isOpen }) => isOpen)
  expect(opened).toEqual([true, true, false, false, false, false])
  await saveLeadDays(db, admin.id, 1)
  expect((await list()).map(({ isOpen }) => isOpen)).toEqual(opened)
  expect(await readLeadDays(db)).toBe(1)
  expect(await db.adminEvent.count({ where: { actorId: admin.id, action: 'settings_updated' } })).toBe(2)
  await saveLeadDays(db, admin.id, 1)
  expect(await db.adminEvent.count({ where: { actorId: admin.id } })).toBe(2)
  await saveLeadDays(db, admin.id, initial)
})
