import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { getFilesFolder } from '../files/folder'
import { join, resolve } from 'node:path'
import { isLocalSite } from '../env'
import type { MediaAccess, MediaKind, MediaProvider, MediaRequest } from './provider'
import { MEDIA_TTL } from './provider'

/**
 * Fournisseur local, pour cette machine seulement. Ses fichiers sont hors de « public/ » : seule la route
 * /api/program/file les donne, avec une adresse signée et une nouvelle vérification de l'accès à chaque morceau.
 */
const FILES = {
  video: [
    { end: '-360.webm', type: 'video/webm; codecs="vp9, opus"', height: 360 },
    { end: '-720.webm', type: 'video/webm; codecs="vp9, opus"', height: 720 },
    { end: '-360.mp4', type: 'video/mp4; codecs="avc1.64001e, mp4a.40.2"', height: 360 },
    { end: '-720.mp4', type: 'video/mp4; codecs="avc1.64001f, mp4a.40.2"', height: 720 },
    // Envoyées depuis l'administration : une seule taille, celle du fichier d'origine
    { end: '.webm', type: 'video/webm', height: null },
    { end: '.mp4', type: 'video/mp4', height: null },
  ],
  audio: [{ end: '.mp3', type: 'audio/mpeg', height: null }, { end: '.m4a', type: 'audio/mp4', height: null }],
  sheet: [{ end: '.pdf', type: 'application/pdf', height: null }],
} as const satisfies Record<MediaKind, readonly { end: string, type: string, height: number | null }[]>

export interface LocalFile { module: string, kind: MediaKind, assetId: string, path: string, type: string, size: number }
export interface LocalMedia extends MediaProvider {
  /** Null : adresse fausse, expirée, ou donnée à une autre personne. */
  open(token: string, userId: string, now?: Date): Promise<LocalFile | null>
  /** Pour l'aperçu de l'équipe, dont la route vérifie déjà les droits. */
  find(kind: MediaKind, assetId: string): Promise<Omit<LocalFile, 'module'> | null>
}

export function assertLocalMediaAllowed(appUrl: string): void {
  if (!isLocalSite(appUrl)) throw new Error('Médias locaux refusés : ce site n\'est pas sur cette machine.')
}

const sizeOf = (path: string) => stat(path).then(file => file.isFile() ? file.size : null, () => null)

export function createLocalMedia({ APP_URL, AUTH_KEY }: { APP_URL: string, AUTH_KEY: string }, only?: string): LocalMedia {
  assertLocalMediaAllowed(APP_URL)
  return createOwnFiles(AUTH_KEY, only ? [only] : [resolve('media-local'), getFilesFolder()])
}

/** Des fichiers de notre disque, donnés avec une adresse signée. Avec Bunny : les audios et les fiches seulement. */
export function createOwnFiles(AUTH_KEY: string, folders: string[]): LocalMedia {
  const key = Buffer.from(hkdfSync('sha256', Buffer.from(AUTH_KEY, 'base64'), '', 'media-address', 32))
  // La personne entre dans la signature, jamais dans l'adresse
  const sign = (payload: string, userId: string) => createHmac('sha256', key).update(`${payload}\0${userId}`).digest()

  /** Les vidéos de test d'abord, puis les fichiers envoyés. */
  async function locate(name: string): Promise<{ path: string, size: number } | null> {
    for (const folder of folders) {
      const path = join(folder, name), size = await sizeOf(path)
      if (size !== null) return { path, size }
    }
    return null
  }

  return {
    name: 'local',
    startUpload: async () => ({ protocol: 'parts' }),
    async getSources({ userId, module, kind, assetId }: MediaRequest, now = new Date()): Promise<MediaAccess | null> {
      if (!/^[\w-]{1,100}$/.test(assetId)) return null
      const expiresAt = new Date(now.getTime() + MEDIA_TTL)
      const sources = []
      for (const [index, { end, type, height }] of FILES[kind].entries()) {
        if (!await locate(assetId + end)) continue
        const payload = Buffer.from(JSON.stringify([module, kind, assetId, index, expiresAt.getTime()])).toString('base64url')
        sources.push({ src: `/api/program/file?token=${payload}.${sign(payload, userId).toString('base64url')}`, type, height })
      }
      return sources.length ? { sources, expiresAt } : null
    },
    async open(token, userId, now = new Date()) {
      const [payload, signature, ...rest] = token.split('.')
      if (!payload || !signature || rest.length) return null
      const given = Buffer.from(signature, 'base64url'), expected = sign(payload, userId)
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
      const [module, kind, assetId, index, until] = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as [string, MediaKind, string, number, number]
      if (until <= now.getTime()) return null
      const { end, type } = FILES[kind][index]!
      const file = await locate(assetId + end)
      return file && { module, kind, assetId, ...file, type: type.split(';')[0]! }
    },
    async find(kind, assetId) {
      if (!/^[\w-]{1,100}$/.test(assetId)) return null
      for (const { end, type } of FILES[kind]) {
        const file = await locate(assetId + end)
        if (file) return { kind, assetId, ...file, type: type.split(';')[0]! }
      }
      return null
    },
  }
}
