// Tire les icônes en PNG des SVG du logo. Après logo.py : node design/outils/icones.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const dossier = 'design/public/logo'
const navigateur = await chromium.launch({ channel: 'chromium' })
for (const [source, sortie, taille] of [['favicon-16', 'favicon-16', 16], ['favicon-32', 'favicon-32', 32], ['icone', 'icone-180', 180], ['icone', 'icone-512', 512]]) {
  const page = await navigateur.newPage({ viewport: { width: taille, height: taille } })
  const svg = await readFile(`${dossier}/${source}.svg`, 'utf8')
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${taille}px;height:${taille}px}</style>${svg}`)
  await writeFile(`${dossier}/${sortie}.png`, await page.screenshot({ omitBackground: true }))
  await page.close()
}
await navigateur.close()
