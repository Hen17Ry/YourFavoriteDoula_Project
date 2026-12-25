import { spawn } from 'node:child_process'

/** Lance le site et le processus des e-mails ensemble : pnpm local. Ctrl+C arrête les deux. */
const children = [['dev'], ['worker']].map(args => spawn('pnpm', args, { stdio: 'inherit', detached: true }))

let stopping = false
function stop(code = 0): void {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const { pid } of children) {
    try {
      // Le groupe entier : pnpm lance lui-même un autre processus
      if (pid) process.kill(-pid, 'SIGTERM')
    }
    catch { /* déjà arrêté */ }
  }
}
for (const child of children) child.on('exit', code => stop(code ?? 0))
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
