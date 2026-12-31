import 'dotenv/config'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * pnpm recording:up : démarre le service d'enregistrement, une fois ses trois lignes écrites dans .env (docs/appels-video.md).
 * Il ne commence aucun enregistrement : le réglage de l'administrateur reste éteint.
 */
const { RECORDING_DIR, RECORDING_HEALTH_URL, LIVEKIT_REDIS } = process.env
if (!RECORDING_DIR || !RECORDING_HEALTH_URL || !LIVEKIT_REDIS) {
  console.error('Écrivez d\'abord LIVEKIT_REDIS, RECORDING_DIR et RECORDING_HEALTH_URL dans .env : le modèle est dans .env.example.')
  process.exit(1)
}
// Les sons y passent en clair quelques instants : ce dossier n'est lu que par vous
const folder = resolve(RECORDING_DIR)
mkdirSync(folder, { recursive: true })
chmodSync(folder, 0o700)
const { status } = spawnSync('docker', ['compose', '--profile', 'recording', 'up', '-d', 'livekit', 'redis-video', 'egress'], {
  stdio: 'inherit', env: { ...process.env, RECORDING_DIR: folder, RECORDING_UID: String(process.getuid?.() ?? 1000) },
})
process.exit(status ?? 1)
