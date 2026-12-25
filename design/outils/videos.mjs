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
    // Un quart d'écran par seconde dans le récit, pour lire deux fois ; un peu plus vite dans les sections
    const blocs = [...document.querySelectorAll('[data-bloc]')]
    let avant = depart, y = 0
    await new Promise((fini) => {
      const pas = () => {
        const maintenant = performance.now(), fin = document.documentElement.scrollHeight - innerHeight
        const recit = blocs.some((b) => {
          const { top, bottom } = b.getBoundingClientRect()
          return top < innerHeight / 2 && bottom > innerHeight / 2
        })
        y = Math.min(fin, y + (maintenant - avant) / 1000 * innerHeight * (recit ? 0.25 : 0.45))
        avant = maintenant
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
