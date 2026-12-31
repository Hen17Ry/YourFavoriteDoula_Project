import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'

/**
 * Logo des e-mails : une image, car Gmail et Outlook n'affichent pas le SVG. Il garde son fond rose, donc il reste lisible quand une
 * messagerie inverse les couleurs. À relancer seulement si le logo change : pnpm tsx scripts/mail-logo.ts
 */
const logo = await sharp('public/logo/navbar.svg', { density: 300 }).resize({ width: 400 }).toBuffer()
const { height = 0 } = await sharp(logo).metadata()
const image = await sharp({ create: { width: 480, height: height + 56, channels: 3, background: '#f4b4c3' } })
  .composite([{ input: logo, left: 40, top: 28 }]).png({ palette: true, colours: 64, compressionLevel: 9 }).toBuffer()
await writeFile('server/utils/mail-logo.ts', `/** Écrit par scripts/mail-logo.ts, à partir de public/logo/navbar.svg. */\nexport const MAIL_LOGO = { width: 240, height: ${(height + 56) / 2}, base64: '${image.toString('base64')}' }\n`)
console.info(`Logo des e-mails : ${image.length} octets`)
