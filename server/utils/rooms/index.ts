import { resolve } from 'node:path'
import { getEnv } from '../env'
import { createLivekit } from './livekit'
import type { RoomProvider } from './provider'

let provider: RoomProvider | undefined

/** Faux : ce site n'a pas de service vidéo. Les appels passent alors par le lien de secours, s'il est activé. */
export const hasRooms = () => Boolean(getEnv().LIVEKIT_API_KEY)

/** Le service vidéo de ce site. Aucun autre fichier ne sait lequel c'est. */
export function useRooms(): RoomProvider {
  const env = getEnv()
  if (!env.LIVEKIT_API_KEY) throw new Error('Aucun service vidéo')
  provider ??= createLivekit({ url: env.LIVEKIT_URL, publicUrl: env.LIVEKIT_PUBLIC_URL, apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET!, isLocal: env.isLocal, recording: env.RECORDING_DIR && env.RECORDING_HEALTH_URL ? { folder: resolve(env.RECORDING_DIR), healthUrl: env.RECORDING_HEALTH_URL } : null })
  return provider
}
