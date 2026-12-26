import { spawnSync } from 'node:child_process'

/**
 * Tests de navigateur : pnpm test:e2e. Les mêmes tests, en deux passages. Ceux marqués @lourd demandent tout le processeur
 * (défilement de l'accueil, 3D, longs parcours de réservation) : ils passent un par un, après les autres, avec le même délai et les mêmes contrôles.
 */
const args = process.argv.slice(2)
const run = (...options: string[]) => spawnSync('pnpm', ['exec', 'playwright', 'test', '--pass-with-no-tests', ...options, ...args], { stdio: 'inherit' }).status ?? 1
const usual = run('--grep-invert', '@lourd')
const heavy = run('--grep', '@lourd', '--workers', '1')
console.info(`\nTests courants : ${usual ? 'ÉCHEC' : 'réussis'}. Tests lourds, un par un : ${heavy ? 'ÉCHEC' : 'réussis'}.`)
process.exitCode = usual || heavy
