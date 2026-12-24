// Filme le défilement complet du récit, sur mobile et ordinateur.
// « pnpm dev » dans un terminal, puis : node design/outils/videos.mjs [adresse]
import { rename } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const adresse = process.argv[2] ?? 'http://127.0.0.1:3000'
const dossier = 'design/captures'
const navigateur = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl'] })
for (const [nom, width, height, qualite] of [['mobile', 390, 844, 'legere'], ['ordinateur', 1440, 900, 'complete']]) {
  const contexte = await navigateur.newContext({ viewport: { width, height }, recordVideo: { dir: dossier, size: { width, height } } })
  const page = await contexte.newPage()
  await page.goto(`${adresse}/dev/design/facade?qualite=${qualite}`)
  await page.addStyleTag({ content: 'nuxt-devtools-frame { display: none !important }' })
  await page.waitForSelector('.en-scene', { state: 'attached' })
  await page.waitForTimeout(2000)
  await page.evaluate(async () => {
    const fin = document.documentElement.scrollHeight - innerHeight
    const duree = 60_000
    const depart = performance.now()
    await new Promise((fini) => {
      const pas = () => {
        const part = Math.min(1, (performance.now() - depart) / duree)
        window.scrollTo({ top: part * fin, behavior: 'instant' })
        if (part < 1) requestAnimationFrame(pas)
        else fini()
      }
      pas()
    })
  })
  await page.waitForTimeout(2000)
  const video = page.video()
  await contexte.close()
  await rename(await video.path(), `${dossier}/recit-${nom}.webm`)
}
await navigateur.close()
