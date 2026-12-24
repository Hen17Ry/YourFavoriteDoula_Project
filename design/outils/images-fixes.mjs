// Tire les images fixes des scènes 3D, pour les appareils qui ne peuvent pas les afficher.
// « pnpm dev » dans un terminal, puis : node design/outils/images-fixes.mjs [adresse]
import { chromium } from '@playwright/test'

const adresse = process.argv[2] ?? 'http://127.0.0.1:3000'
const dossier = 'design/public/facade/images'
// Moment de chaque image, compté en écrans de défilement
const moments = [0, 3.7, 8.2, 10.55, 12.6, 15.1, 17.2]
const formats = [['large', 1600, 1000, 'complete'], ['haut', 900, 1600, 'legere']]

const navigateur = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl'] })
const { writeFile, mkdir } = await import('node:fs/promises')
await mkdir(dossier, { recursive: true })
for (const [nom, width, height, qualite] of formats) {
  const page = await navigateur.newPage({ viewport: { width, height } })
  await page.goto(`${adresse}/dev/design/facade?qualite=${qualite}`)
  await page.waitForSelector('.en-scene', { state: 'attached' })
  await page.addStyleTag({ content: '.haut, .recit-texte, nuxt-devtools-frame { display: none !important }' })
  await page.waitForTimeout(1500)
  for (const [i, moment] of moments.entries()) {
    await page.evaluate(y => window.scrollTo({ top: y * innerHeight, behavior: 'instant' }), moment)
    await page.waitForTimeout(1000)
    const png = (await page.screenshot()).toString('base64')
    const webp = await page.evaluate(async (source) => {
      const image = new Image()
      image.src = `data:image/png;base64,${source}`
      await image.decode()
      const toile = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      toile.getContext('2d').drawImage(image, 0, 0)
      return toile.toDataURL('image/webp', 0.8).split(',')[1]
    }, png)
    await writeFile(`${dossier}/scene-${i + 1}-${nom}.webp`, Buffer.from(webp, 'base64'))
  }
  await page.close()
}
await navigateur.close()
