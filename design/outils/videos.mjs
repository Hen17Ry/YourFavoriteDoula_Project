// Filme toute la page, sur mobile et ordinateur, à la vitesse d'une lecture tranquille.
// « pnpm dev » dans un terminal, puis : node design/outils/videos.mjs [adresse] [mobile|ordinateur]
import { rename } from 'node:fs/promises'
import { lancer, ouvrirRecit } from './recit.mjs'

const [adresse = 'http://127.0.0.1:3000', seul] = process.argv.slice(2)
const dossier = 'design/captures'
const formats = [['mobile', 390, 844, 'legere'], ['ordinateur', 1440, 900, 'complete']].filter(([nom]) => !seul || nom === seul)
const navigateur = await lancer()
for (const [nom, width, height, qualite] of formats) {
  const contexte = await navigateur.newContext({ viewport: { width, height }, recordVideo: { dir: dossier, size: { width, height } } })
  const page = await contexte.newPage()
  await ouvrirRecit(page, adresse, qualite)
  await page.evaluate(async () => {
    const depart = performance.now()
    const parSeconde = innerHeight * 0.4
    await new Promise((fini) => {
      const pas = () => {
        const fin = document.documentElement.scrollHeight - innerHeight
        const y = Math.min(fin, (performance.now() - depart) / 1000 * parSeconde)
        window.scrollTo({ top: y, behavior: 'instant' })
        if (y < fin) requestAnimationFrame(pas)
        else fini()
      }
      pas()
    })
  })
  await page.waitForTimeout(2000)
  const video = page.video()
  await contexte.close()
  await rename(await video.path(), `${dossier}/page-${nom}.webm`)
}
await navigateur.close()
