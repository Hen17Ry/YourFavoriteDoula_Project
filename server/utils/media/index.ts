import { getEnv } from '../env'
import { getFilesFolder } from '../files/folder'
import type { Bunny } from './bunny'
import { createBunny } from './bunny'
import { createLocalMedia, createOwnFiles } from './local'
import type { LocalMedia } from './local'
import type { MediaProvider } from './provider'

let local: LocalMedia | undefined
let bunny: Bunny | undefined

/** Les fichiers gardés chez nous. Null sans service de médias : la route qui les donne répond alors 404. */
export function useLocalMedia(): LocalMedia | null {
  const env = getEnv()
  if (env.MEDIA_PROVIDER === 'none') return null
  local ??= env.MEDIA_PROVIDER === 'local' ? createLocalMedia(env) : createOwnFiles(env.AUTH_KEY, [getFilesFolder()])
  return local
}

/** Bunny Stream, pour les vidéos seulement. Null : pas choisi, elles restent chez nous. */
export function useBunny(): Bunny | null {
  const env = getEnv()
  if (env.MEDIA_PROVIDER !== 'bunny') return null
  bunny ??= createBunny({ library: env.BUNNY_LIBRARY!, apiKey: env.BUNNY_API_KEY!, host: env.BUNNY_HOST!, tokenKey: env.BUNNY_TOKEN_KEY! })
  return bunny
}

/** Le service de médias. Null : seuls les textes sont disponibles, et un module reste lisible. */
export function useMedia(): MediaProvider | null {
  const own = useLocalMedia(), videos = useBunny()
  if (!own || !videos) return own
  return { name: 'bunny', startUpload: own.startUpload, getSources: (request, now) => (request.kind === 'video' ? videos : own).getSources(request, now) }
}
