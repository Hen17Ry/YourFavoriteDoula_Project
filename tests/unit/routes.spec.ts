import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { PARTIAL_API, PUBLIC_API } from '../../server/utils/access'
import { listApiRoutes } from '../routes'

const pages = (await readdir('app/pages', { recursive: true })).filter(file => file.endsWith('.vue'))
const routes = await listApiRoutes()

describe('droits d\'accès', () => {
  it.each(routes)('$route est publique, ou protégée dans son propre fichier', async ({ route, file }) => {
    const source = await readFile(file, 'utf8')
    if (PUBLIC_API.includes(route)) return
    if (route === 'POST /api/auth/logout') return expect(source).toContain('getAuth(event)')
    expect(source).toMatch(/await require(?:User|Role|RecentLogin|Setup|Stage|Owned)\(event/)
  })

  it('les listes ne contiennent que des routes qui existent', () => {
    const existing = routes.map(({ route }) => route)
    for (const route of [...PUBLIC_API, ...PARTIAL_API]) expect(existing).toContain(route)
  })

  it.each(pages)('la page %s dit qui peut l\'ouvrir', async (page) => {
    expect(await readFile(`app/pages/${page}`, 'utf8')).toMatch(/definePageMeta\(\{ access: '(?:public|guest|setup|verify|mother|doula|admin|reviewer)'(?:, key: route => route\.fullPath)? \}\)/)
  })
})
