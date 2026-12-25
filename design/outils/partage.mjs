// Compose l'image de partage (1200 x 630) : la façade la nuit et le logo. node design/outils/partage.mjs
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const lire = async (chemin, type) => `data:${type};base64,${(await readFile(chemin)).toString('base64')}`
const [fond, logo] = await Promise.all([lire('public/facade/images/scene-1-large.webp', 'image/webp'), lire('public/logo/navbar.svg', 'image/svg+xml')])
const navigateur = await chromium.launch({ channel: 'chromium' })
const page = await navigateur.newPage({ viewport: { width: 1200, height: 630 } })
await page.setContent(`<style>body{margin:0;height:630px;background:url(${fond}) 62% 55%/cover}img{position:absolute;left:40px;top:250px;width:372px}</style><img src="${logo}">`)
await page.waitForTimeout(300)
await page.screenshot({ path: 'public/partage.jpg', quality: 82 })
await navigateur.close()
