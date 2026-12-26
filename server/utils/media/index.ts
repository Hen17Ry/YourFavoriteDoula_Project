import { getEnv } from '../env'
import { createLocalMedia } from './local'
import type { LocalMedia } from './local'
import type { MediaProvider } from './provider'

let local: LocalMedia | undefined

/** Null sur un vrai site : l'adresse des fichiers locaux n'y existe pas. */
export function useLocalMedia(): LocalMedia | null {
  if (getEnv().MEDIA_PROVIDER !== 'local') return null
  local ??= createLocalMedia(getEnv())
  return local
}

/** Le service de vidéos. Étape 13 : le vrai s'ajoute ici, et nulle part ailleurs. Null : seuls les textes sont disponibles. */
export const useMedia = (): MediaProvider | null => useLocalMedia()
