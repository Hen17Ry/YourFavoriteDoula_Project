import { createHmac } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import type { MediaAccess, MediaRequest } from './provider'
import { MEDIA_TTL } from './provider'

export interface BunnyKeys { library: string, apiKey: string, host: string, tokenKey: string }
interface Video { status: number, availableResolutions: string | null, hasMP4Fallback: boolean }

const API = 'https://video.bunnycdn.com'
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
/** 4 : toutes les tailles sont prêtes. Avant, la page dit que la vidéo n'est pas encore là. */
const FINISHED = 4
/** Une copie de l'adresse n'ouvre que cette vidéo, et pendant dix minutes. */
export function signBunny({ host, tokenKey }: Pick<BunnyKeys, 'host' | 'tokenKey'>, guid: string, file: string, expiresAt: Date): string {
  const folder = `/${guid}/`, expires = String(Math.floor(expiresAt.getTime() / 1000))
  const token = `HS256-${createHmac('sha256', tokenKey).update(`${folder}${expires}token_path=${folder}`).digest('base64url')}`
  return `https://${host}${folder}${file}?token=${token}&token_path=${encodeURIComponent(folder)}&expires=${expires}`
}

/**
 * Bunny Stream : les vidéos seulement. Les audios et les fiches, plus légers, restent sur notre serveur.
 * https://docs.bunny.net/stream. Le navigateur ne voit que la zone de diffusion ; la clé de l'API ne sort jamais du serveur.
 */
export function createBunny(keys: BunnyKeys, fetcher: typeof fetch = fetch) {
  const known = new Map<string, { heights: number[], until: number }>()
  const call = async (path: string, init: RequestInit & { duplex?: 'half' } = {}, timeoutMs = 8000) => {
    const response = await fetcher(`${API}/library/${keys.library}/videos${path}`, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs), headers: { AccessKey: keys.apiKey, accept: 'application/json', ...init.headers } })
    if (response.status === 404) return null
    // Sans le texte de la réponse : il n'aide personne et pourrait finir dans un journal
    if (!response.ok) throw new Error(`Service de vidéos : ${response.status}`)
    return await response.json() as unknown
  }

  async function getHeights(guid: string, now: number): Promise<number[]> {
    const kept = known.get(guid)
    if (kept && kept.until > now) return kept.heights
    const video = await call(`/${guid}`) as Video | null
    if (video?.status !== FINISHED || !video.hasMP4Fallback) return []
    // Au-dessus de 720, la version MP4 n'existe pas
    const heights = (video.availableResolutions ?? '').split(',').map(value => Number.parseInt(value)).filter(height => height > 0 && height <= 720).sort((a, b) => a - b)
    if (known.size > 500) known.clear()
    if (heights.length) known.set(guid, { heights, until: now + MEDIA_TTL })
    return heights
  }

  return {
    host: keys.host,
    /** Envoie un fichier déjà vérifié. Rend le numéro de la vidéo chez Bunny. Sans nom ni titre utile à un inconnu. */
    async store(path: string, size: number): Promise<string> {
      const created = await call('', { method: 'POST', body: JSON.stringify({ title: 'module' }), headers: { 'content-type': 'application/json' } }) as { guid?: string } | null
      const guid = created?.guid
      if (!guid || !GUID.test(guid)) throw new Error('Service de vidéos : réponse inattendue')
      try {
        await call(`/${guid}`, { method: 'PUT', body: Readable.toWeb(createReadStream(path)) as BodyInit, duplex: 'half', headers: { 'content-type': 'application/octet-stream', 'content-length': String(size) } }, 60 * 60_000)
      }
      catch (error) {
        await call(`/${guid}`, { method: 'DELETE' }).catch(() => {})
        throw error
      }
      return guid
    },
    async getSources({ assetId }: Pick<MediaRequest, 'assetId'>, now = new Date()): Promise<MediaAccess | null> {
      if (!GUID.test(assetId)) return null
      const expiresAt = new Date(now.getTime() + MEDIA_TTL), heights = await getHeights(assetId, now.getTime())
      return heights.length ? { expiresAt, sources: heights.map(height => ({ src: signBunny(keys, assetId, `play_${height}p.mp4`, expiresAt), type: 'video/mp4', height })) } : null
    },
  }
}
export type Bunny = ReturnType<typeof createBunny>
