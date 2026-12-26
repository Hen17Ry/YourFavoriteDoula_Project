import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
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

describe('la progression reste privée', () => {
  it('seuls le programme de la mère, son export, l\'effacement et les totaux anonymes nomment cette table', async () => {
    const files = (await readdir('server', { recursive: true })).filter(file => file.endsWith('.ts'))
    const readers = []
    for (const file of files) if (/moduleProgress/.test(await readFile(`server/${file}`, 'utf8'))) readers.push(file)
    expect(readers.sort()).toEqual(['utils/export.ts', 'utils/program-totals.ts', 'utils/program.ts'])
  })
})

describe('l\'administration ne touche pas à l\'intime', () => {
  it('aucun de ses fichiers ne lit messages, plans, notes, dates ou accords', async () => {
    const routes = (await readdir('server/api/admin', { recursive: true })).filter(file => file.endsWith('.ts')).map(file => `server/api/admin/${file}`)
    const utils = ['admin', 'departure', 'cohorts', 'offers', 'doulas', 'settings', 'journal', 'account-notices', 'sales', 'refunds', 'proposals', 'checkout', 'installments', 'module-openings'].map(name => `server/utils/${name}.ts`)
    expect(routes.length).toBeGreaterThan(15)
    for (const file of [...routes, ...utils]) {
      expect(await readFile(file, 'utf8'), file).not.toMatch(/\.(?:message|plan|medicalNote|journey|consent|weeklyMessageDelivery|moduleProgress)\.|\b(?:journey|plans|medicalNotes|motherMessages|consents|dueDate|birthDate)\b/)
    }
  })
})
