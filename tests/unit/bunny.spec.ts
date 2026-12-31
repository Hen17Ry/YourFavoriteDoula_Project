import { createHmac } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createBunny, signBunny } from '../../server/utils/media/bunny'

const guid = '0a1b2c3d-0a1b-4a1b-8a1b-0a1b2c3d4e5f'
const keys = { library: '12345', apiKey: 'cle-de-test-sans-valeur-000', host: 'vz-essai.b-cdn.net', tokenKey: 'signature-de-test-sans-valeur' }
const now = new Date('2027-01-05T10:00:00Z')

/** Bunny, en faux : aucune demande ne sort. */
function fake(video: object | null, options: { failUpload?: boolean } = {}) {
  const calls: { url: string, method: string, key: string | undefined }[] = []
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, method: init.method ?? 'GET', key: (init.headers as Record<string, string>).AccessKey })
    if (init.method === 'POST') return Response.json({ guid })
    if (init.method === 'PUT') return options.failUpload ? new Response('détail interne', { status: 500 }) : Response.json({ success: true })
    if (init.method === 'DELETE') return Response.json({ success: true })
    return video ? Response.json(video) : new Response('', { status: 404 })
  }) as unknown as typeof fetch
  return { bunny: createBunny(keys, fetcher), calls }
}

describe('Bunny Stream', () => {
  it('signe une adresse limitée à une vidéo et à dix minutes, comme le demande la documentation', () => {
    const url = new URL(signBunny(keys, guid, 'play_360p.mp4', new Date(now.getTime() + 600_000)))
    const expires = String(now.getTime() / 1000 + 600)
    expect(url.host).toBe(keys.host)
    expect(url.pathname).toBe(`/${guid}/play_360p.mp4`)
    expect(url.searchParams.get('token_path')).toBe(`/${guid}/`)
    expect(url.searchParams.get('expires')).toBe(expires)
    expect(url.searchParams.get('token')).toBe(`HS256-${createHmac('sha256', keys.tokenKey).update(`/${guid}/${expires}token_path=/${guid}/`).digest('base64url')}`)
    expect(url.href).not.toContain(keys.tokenKey)
  })

  it('donne les tailles prêtes, jusqu\'à 720, et ne redemande pas la même vidéo à chaque lecture', async () => {
    const { bunny, calls } = fake({ status: 4, hasMP4Fallback: true, availableResolutions: '1080p,360p,720p' })
    const access = await bunny.getSources({ assetId: guid }, now)
    expect(access!.sources.map(({ height }) => height)).toEqual([360, 720])
    expect(access!.expiresAt.getTime() - now.getTime()).toBe(600_000)
    await bunny.getSources({ assetId: guid }, now)
    expect(calls).toHaveLength(1)
    // La clé de l'API reste entre serveurs
    expect(JSON.stringify(access)).not.toContain(keys.apiKey)
  })

  it('vidéo absente, encore en préparation ou nom inattendu : rien', async () => {
    expect(await fake(null).bunny.getSources({ assetId: guid }, now)).toBeNull()
    expect(await fake({ status: 3, hasMP4Fallback: true, availableResolutions: '360p' }).bunny.getSources({ assetId: guid }, now)).toBeNull()
    expect(await fake({ status: 4, hasMP4Fallback: false, availableResolutions: '360p' }).bunny.getSources({ assetId: guid }, now)).toBeNull()
    const { bunny, calls } = fake({ status: 4 })
    for (const assetId of ['../videos', 'abc', `${guid}/..`]) expect(await bunny.getSources({ assetId }, now), assetId).toBeNull()
    expect(calls).toEqual([])
  })

  it('envoie un fichier vérifié ; un envoi raté ne laisse rien chez Bunny, ni son détail dans l\'erreur', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'video-')), path = join(folder, 'v.mp4')
    await writeFile(path, 'vidéo')
    try {
      const good = fake(null)
      expect(await good.bunny.store(path, 6)).toBe(guid)
      expect(good.calls.map(({ method }) => method)).toEqual(['POST', 'PUT'])
      const bad = fake(null, { failUpload: true })
      await expect(bad.bunny.store(path, 6)).rejects.toThrow(/^Service de vidéos : 500$/)
      expect(bad.calls.map(({ method }) => method)).toEqual(['POST', 'PUT', 'DELETE'])
    }
    finally {
      await rm(folder, { recursive: true })
    }
  })
})
