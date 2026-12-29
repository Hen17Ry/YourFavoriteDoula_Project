import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { OBJECTS, TAKES_AN_ID } from '../objects'
import { buildRightsTable, LOGIN_STEPS, RIGHTS } from '../rights'
import { listApiRoutes } from '../routes'

describe('tableau des droits', () => {
  it('chaque route y figure une fois, et une seule', async () => {
    const listed = [...RIGHTS.flatMap(({ routes }) => routes), ...LOGIN_STEPS].sort()
    expect(listed).toEqual((await listApiRoutes()).map(({ route }) => route).sort())
  })

  it('docs/securite.md contient exactement ce tableau', async () => {
    expect(await readFile('docs/securite.md', 'utf8')).toContain(buildRightsTable())
  })
})

describe('l\'identifiant d\'une autre', () => {
  it('chaque route qui reçoit un identifiant a son attaque écrite, ou la raison de ne pas en avoir', async () => {
    const asked: string[] = []
    for (const { route, file } of await listApiRoutes()) {
      // L'administration entière : aucune donnée n'y appartient à un administrateur plutôt qu'à un autre
      if (!file.startsWith('server/api/admin/') && TAKES_AN_ID.test(await readFile(file, 'utf8'))) asked.push(route)
    }
    expect(asked.length).toBeGreaterThan(60)
    expect(Object.keys(OBJECTS).sort()).toEqual(asked.sort())
  })
})

describe('la progression reste privée', () => {
  it('seuls le programme de la mère, son export, l\'effacement et les totaux anonymes nomment cette table', async () => {
    const files = (await readdir('server', { recursive: true })).filter(file => file.endsWith('.ts'))
    const readers = []
    for (const file of files) if (/moduleProgress/.test(await readFile(`server/${file}`, 'utf8'))) readers.push(file)
    expect(readers.sort()).toEqual(['utils/export.ts', 'utils/program-totals.ts', 'utils/program.ts'])
  })
})

describe('le texte d\'un message', () => {
  it('ne s\'ouvre qu\'à deux endroits : la conversation, et l\'export de la mère', async () => {
    const files = [...(await readdir('server', { recursive: true })).map(file => `server/${file}`), ...(await readdir('worker')).map(file => `worker/${file}`)].filter(file => file.endsWith('.ts'))
    const readers = []
    for (const file of files) if (/openMessage/.test(await readFile(file, 'utf8'))) readers.push(file)
    expect(readers.sort()).toEqual(['server/utils/export.ts', 'server/utils/message-crypto.ts', 'server/utils/messages.ts'])
  })
})

describe('l\'administration ne touche pas à l\'intime', () => {
  it('aucun de ses fichiers ne lit messages, plans, notes, dates ou accords', async () => {
    const routes = (await readdir('server/api/admin', { recursive: true })).filter(file => file.endsWith('.ts')).map(file => `server/api/admin/${file}`)
    const utils = ['admin', 'departure', 'cohorts', 'offers', 'doulas', 'settings', 'journal', 'account-notices', 'sales', 'refunds', 'proposals', 'checkout', 'installments', 'module-openings', 'cohort-sessions', 'appointments', 'help', 'message-totals'].map(name => `server/utils/${name}.ts`)
    expect(routes.length).toBeGreaterThan(15)
    for (const file of [...routes, ...utils]) {
      expect(await readFile(file, 'utf8'), file).not.toMatch(/\.(?:message|plan|medicalVisit|notebookShare|journey|consent|weeklyMessageDelivery|moduleProgress)\.|\b(?:journey|plans|medicalVisits|notebookShares|motherMessages|consents|dueDate|birthDate)\b/)
    }
  })
})
