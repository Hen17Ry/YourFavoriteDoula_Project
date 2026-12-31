import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

/**
 * Crée les deux clés du service vidéo dans .env, sans jamais les afficher : pnpm video:keys. Les relancer remplace les anciennes ;
 * redémarrer ensuite « pnpm services:up », le site et le worker. --si-absentes : ne touche pas à des clés déjà là.
 */
const FILE = '.env'
if (!existsSync(FILE)) {
  console.error('Fichier .env absent : copiez d\'abord .env.example vers .env.')
  process.exit(1)
}
let text = readFileSync(FILE, 'utf8')
const read = (name: string) => text.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1]?.trim()
const isReady = Boolean(read('LIVEKIT_API_KEY') && read('LIVEKIT_API_SECRET'))
if (!isReady || !process.argv.includes('--si-absentes')) {
  const values = { LIVEKIT_API_KEY: `video_${randomBytes(6).toString('hex')}`, LIVEKIT_API_SECRET: randomBytes(36).toString('base64url') }
  for (const [name, value] of Object.entries(values)) {
    const line = new RegExp(`^${name}=.*$`, 'm')
    // Une fonction : « $ » dans une valeur ne doit rien vouloir dire
    text = line.test(text) ? text.replace(line, () => `${name}=${value}`) : `${text.replace(/\n*$/, '\n')}${name}=${value}\n`
  }
  writeFileSync(FILE, text)
  chmodSync(FILE, 0o600)
  console.info(isReady ? 'Nouvelles clés vidéo écrites dans .env. Relancez les services, le site et le worker.' : 'Clés vidéo créées dans .env.')
}
