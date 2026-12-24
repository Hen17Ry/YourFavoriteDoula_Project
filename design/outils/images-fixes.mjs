// Tire les images fixes des scènes 3D, pour les appareils qui ne peuvent pas les afficher.
// « pnpm dev » dans un terminal, puis : node design/outils/images-fixes.mjs [adresse] [large|haut]
import { mkdir, writeFile } from 'node:fs/promises'
import { DEBUTS } from '../app/facade3d/decoupage.ts'
import { aller, lancer, ouvrirRecit } from './recit.mjs'

const [adresse = 'http://127.0.0.1:3000', seul] = process.argv.slice(2)
const dossier = 'design/public/facade/images'
// Moment de chaque image, compté depuis le début de sa scène
const moments = [0, 1.15, 2.7, 1.2, 1.3, 1.7, 0.6].map((m, i) => DEBUTS[i] + m)
const formats = [['large', 1600, 1000, 'complete'], ['haut', 900, 1600, 'legere']].filter(([nom]) => !seul || nom === seul)

const navigateur = await lancer()
await mkdir(dossier, { recursive: true })
for (const [nom, width, height, qualite] of formats) {
  const page = await navigateur.newPage({ viewport: { width, height } })
  await ouvrirRecit(page, adresse, qualite)
  // Le lieu seul : ni en-tête, ni textes, ni sections de lecture
  await page.addStyleTag({ content: 'header, .cadre, .mock { visibility: hidden !important } main > :not(.plateau, [data-bloc]) { opacity: 0 !important }' })
  for (const [i, moment] of moments.entries()) {
    await aller(page, moment)
    const png = (await page.screenshot()).toString('base64')
    const webp = await page.evaluate(async (source) => {
      const image = new Image()
      image.src = `data:image/png;base64,${source}`
      await image.decode()
      const toile = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      toile.getContext('2d').drawImage(image, 0, 0)
      return toile.toDataURL('image/webp', 0.66).split(',')[1]
    }, png)
    await writeFile(`${dossier}/scene-${i + 1}-${nom}.webp`, Buffer.from(webp, 'base64'))
  }
  await page.close()
}
await navigateur.close()
