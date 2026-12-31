import { readdirSync, statSync } from 'node:fs'
import { build } from 'esbuild'
import { getCodeIssues } from './publication'

/**
 * Le worker et les commandes du serveur, en JavaScript, rangés à côté du site : « .output/server/outils ». L'image de production n'a
 * donc ni TypeScript, ni outils de développement. Seul « sharp », qui contient du code machine, reste à part : le site l'a déjà.
 */
const COMMANDS = ['create-admin', 'disable-admin', 'reset-two-factor', 'prepare-contents', 'check-publication', 'rekey-messages', 'mail-test', 'replay-erasures']

async function main(): Promise<void> {
  await build({
    entryPoints: [{ in: 'worker/index.ts', out: 'worker' }, ...COMMANDS.map(name => ({ in: `scripts/${name}.ts`, out: name }))],
    outdir: '.output/server/outils',
    outExtension: { '.js': '.mjs' },
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    external: ['sharp', 'pg-native', 'msgpackr-extract'],
    define: { __CODE_ISSUES__: JSON.stringify(getCodeIssues()) },
    // Quelques dépendances demandent encore « require »
    banner: { js: 'import { createRequire as __createRequire } from \'node:module\'; const require = __createRequire(import.meta.url);' },
    legalComments: 'none',
    logLevel: 'warning',
  })
  const size = readdirSync('.output/server/outils').reduce((sum, name) => sum + statSync(`.output/server/outils/${name}`).size, 0)
  console.log(`Worker et commandes prêts : ${(size / 1e6).toFixed(1)} Mo.`)
}
main().catch(() => {
  console.error('Échec : lancez d\'abord « pnpm build ».')
  process.exitCode = 1
})
