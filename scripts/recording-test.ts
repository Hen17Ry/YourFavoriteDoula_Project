import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * pnpm recording:test : un court enregistrement avec le vrai service, entre deux navigateurs, puis l'écoute et l'effacement. Lancer « pnpm build » avant.
 * À part des autres tests : l'image du service pèse 3,8 Go. Base, Redis et fichiers de test seulement.
 */
const folder = mkdtempSync(join(tmpdir(), 'yfd-sons-'))
const { status } = spawnSync('pnpm', ['exec', 'playwright', 'test', 'recording.spec.ts', '--workers=1', '--project=desktop', ...process.argv.slice(2)], {
  stdio: 'inherit', env: { ...process.env, TEST_RECORDING_DIR: folder, TEST_LIVEKIT_REDIS: '127.0.0.1:6391', RECORDING_UID: String(process.getuid?.() ?? 1000) },
})
rmSync(folder, { recursive: true, force: true })
process.exit(status ?? 1)
