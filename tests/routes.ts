import { readdir } from 'node:fs/promises'

/** Toutes les routes d'API, lues dans les noms de fichiers : une nouvelle route est vérifiée sans rien ajouter. */
export async function listApiRoutes(): Promise<{ route: string, method: string, path: string, file: string }[]> {
  const files = (await readdir('server/api', { recursive: true })).filter(file => file.endsWith('.ts')).sort()
  return files.map((file) => {
    const match = file.match(/^(.+)\.(get|post|put|patch|delete)\.ts$/)
    if (!match) throw new Error(`Route sans méthode dans son nom : ${file}`)
    const method = match[2]!.toUpperCase()
    const path = `/api/${match[1]!.replace(/(?:^|\/)index$/, '').replace(/\[[^\]]+\]/g, '00000000-0000-7000-8000-000000000000')}`
    return { route: `${method} ${path}`, method, path, file: `server/api/${file}` }
  })
}
