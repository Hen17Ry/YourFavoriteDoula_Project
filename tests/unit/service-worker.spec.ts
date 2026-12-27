import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { BASE_ALERT } from '../../server/utils/contents/alert'
import { buildNumbersPage, buildServiceWorker } from '../../server/utils/offline-page'

/** Un navigateur minuscule : juste ce que le service worker touche. */
function start(zone = 'Europe/Brussels') {
  const stores = new Map<string, Map<string, Response>>([['numeros-ancien', new Map()]]), asked: string[] = [], shown: unknown[] = []
  const handlers: Record<string, (event: object) => void> = {}
  let isOnline = true
  const context = {
    Response, URL, JSON,
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) },
    fetch: async (request: string | { url: string }) => {
      if (!isOnline) throw new TypeError('hors connexion')
      asked.push(typeof request === 'string' ? request : request.url)
      return new Response(buildNumbersPage('nonce', BASE_ALERT), { headers: { 'Content-Security-Policy': 'style-src nonce' } })
    },
    caches: {
      open: async (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map())
        const store = stores.get(name)!
        return { put: async (key: string, value: Response) => void store.set(key, value), match: async (key: string) => store.get(key)?.clone() }
      },
      keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name),
    },
    self: { addEventListener: (name: string, run: (event: object) => void) => void (handlers[name] = run), skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: { showNotification: async (...args: unknown[]) => void shown.push(args) } },
  }
  runInNewContext(buildServiceWorker(BASE_ALERT), context)
  const fire = async (name: string, event: object = {}) => {
    const waits: Promise<unknown>[] = []
    let answer: Promise<Response> | undefined
    handlers[name]!({ ...event, waitUntil: (work: Promise<unknown>) => waits.push(work), respondWith: (work: Promise<Response>) => answer = work })
    await Promise.all(waits)
    return answer
  }
  return { fire, stores, shown, asked, goOffline: () => isOnline = false }
}

describe('service worker', () => {
  it('ne garde que la page des numéros, et efface l\'ancienne version', async () => {
    const { fire, stores } = start()
    await fire('install')
    await fire('activate')
    expect([...stores.keys()]).toHaveLength(1)
    expect([...stores.keys()][0]).toMatch(/^numeros-[\da-f]{12}$/)
    for (const [mode, url] of [['navigate', '/espace'], ['navigate', '/espace/messages']] as const) await fire('fetch', { request: { mode, url, method: 'GET' } })
    expect([...stores.values()].flatMap(store => [...store.keys()]), 'aucune page privée').toEqual(['/numeros'])
  })

  it('laisse passer tout ce qui n\'est pas l\'ouverture d\'une page', async () => {
    const { fire } = start()
    for (const request of [{ mode: 'cors', method: 'GET', url: '/api/mother/messages' }, { mode: 'same-origin', method: 'POST', url: '/api/mother/pause' }, { mode: 'navigate', method: 'POST', url: '/x' }]) expect(await fire('fetch', { request })).toBeUndefined()
  })

  it('sans connexion : les numéros, le pays de l\'appareil, et la phrase qui l\'explique', async () => {
    const { fire, goOffline } = start()
    await fire('install')
    goOffline()
    const response = (await fire('fetch', { request: { mode: 'navigate', method: 'GET', url: '/espace' } }))!
    const html = await response.text()
    expect(html).toContain('id="pays-be" checked')
    expect(html).toContain('id="off">')
    expect(html).toContain('href="tel:112"')
    expect(response.headers.get('Content-Security-Policy')).toBe('style-src nonce')
  })

  it('la notification ne dit rien, même si le message reçu contenait un texte', async () => {
    const { fire, shown } = start()
    await fire('push', { data: { text: () => 'Bonjour Nina, semaine 30' } })
    expect(JSON.stringify(shown)).toContain('Vous avez un rappel dans YourFavoriteDoula')
    // Le nom du site contient « Doula » : cette phrase exacte est la seule permise, et rien d'autre ne s'y ajoute
    expect(JSON.stringify(shown).replace('Vous avez un rappel dans YourFavoriteDoula', '')).not.toMatch(/Nina|30|bébé|grossesse|doula/i)
  })
})
