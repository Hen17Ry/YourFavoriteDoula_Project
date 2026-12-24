// Outils communs : ouvrir le récit dans un vrai navigateur et se placer à un moment précis.
import { chromium } from '@playwright/test'
import { BLOCS } from '../app/facade3d/decoupage.ts'

export const lancer = () => chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl'] })

/** Attend la 3D et cache les outils de développement. */
export async function ouvrirRecit(page, adresse, qualite) {
  await page.goto(`${adresse}/dev/design/facade?qualite=${qualite}`)
  await page.addStyleTag({ content: 'nuxt-devtools-frame, devframes-onboard { display: none !important }' })
  await page.waitForSelector('.en-scene', { state: 'attached', timeout: 60_000 })
  await page.waitForTimeout(1500)
}

/** Place la page à un moment du récit, compté en écrans. Les sections de lecture ont une hauteur variable. */
export async function aller(page, moment, attente = 1000) {
  const bloc = BLOCS.findLastIndex(b => moment >= b.debut)
  await page.evaluate(([i, ecart]) => {
    const haut = document.querySelectorAll('[data-bloc]')[i].getBoundingClientRect().top + scrollY
    scrollTo({ top: haut + ecart * innerHeight, behavior: 'instant' })
  }, [bloc, moment - BLOCS[bloc].haut])
  await page.waitForTimeout(attente)
}
