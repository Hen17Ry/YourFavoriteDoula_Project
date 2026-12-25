// Mesure le contraste réel des textes du récit, sur l'image 3D, pendant tout le mouvement.
// « pnpm dev » dans un terminal, puis : node design/outils/contraste.mjs [adresse] [pas, en écrans] [largeur]
// Pour chaque texte entièrement visible : contraste avec le pixel le plus défavorable, à 1 % près.
import { SCENES, DEBUTS } from '../../app/facade3d/decoupage.ts'
import { aller, lancer, ouvrirRecit } from './recit.mjs'

const [adresse = 'http://127.0.0.1:3000', pas = '0.15', seule] = process.argv.slice(2)
const formats = [[390, 844, 'legere'], [768, 1024, 'legere'], [1440, 900, 'complete']].filter(([l]) => !seule || l === Number(seule))
const navigateur = await lancer()
const pires = await Promise.all(formats.map(async ([width, height, qualite]) => {
  const page = await navigateur.newPage({ viewport: { width, height } })
  await ouvrirRecit(page, adresse, qualite)
  const resultat = {}
  for (const [i, { id, duree, temps }] of SCENES.entries()) {
    for (const [arrive, repart] of temps) {
      for (let e = Math.max(arrive, 0); e <= Math.min(repart, duree) + 0.01; e += Number(pas)) {
        await aller(page, DEBUTS[i] + e, 350)
        const zones = await page.evaluate(() => [...document.querySelectorAll('.en-scene .temps')]
          .filter(t => getComputedStyle(t).visibility !== 'hidden' && Number(getComputedStyle(t).opacity) > 0.95)
          .flatMap(t => [...t.querySelectorAll('.recit-titre, .recit-suite, p:not(.bulle), a:not(.btn)')])
          .map((el) => {
            const zone = document.createRange()
            zone.selectNodeContents(el)
            const r = zone.getBoundingClientRect(), s = getComputedStyle(el)
            const grand = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700)
            return { texte: el.textContent.trim().slice(0, 28), x: r.x, y: r.y, l: r.width, h: r.height, couleur: s.color, grand }
          }).filter(z => z.l && z.y >= 0 && z.y + z.h <= innerHeight))
        if (!zones.length) continue
        const cache = await page.addStyleTag({ content: '.cadre { opacity: 0 !important }' })
        // Seulement la zone des textes : dix fois moins de points à lire
        const x = Math.floor(Math.min(...zones.map(z => z.x))), y = Math.floor(Math.min(...zones.map(z => z.y)))
        const clip = { x, y, width: Math.ceil(Math.max(...zones.map(z => z.x + z.l))) - x, height: Math.ceil(Math.max(...zones.map(z => z.y + z.h))) - y }
        const png = (await page.screenshot({ clip })).toString('base64')
        await cache.evaluate(el => el.remove())
        const mesures = await page.evaluate(async ([source, zones, { x, y }]) => {
          const image = new Image()
          image.src = `data:image/png;base64,${source}`
          await image.decode()
          const toile = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
          const c = toile.getContext('2d', { willReadFrequently: true })
          c.drawImage(image, 0, 0)
          const luminance = p => [0.2126, 0.7152, 0.0722].reduce((somme, k, i) => somme + k * ((p[i] / 255) <= 0.04045 ? p[i] / 255 / 12.92 : ((p[i] / 255 + 0.055) / 1.055) ** 2.4), 0)
          return zones.map((z) => {
            c.fillStyle = z.couleur
            c.fillRect(0, 0, 1, 1)
            const encre = luminance(c.getImageData(0, 0, 1, 1).data)
            c.drawImage(image, 0, 0)
            const d = c.getImageData(z.x - x, z.y - y, Math.ceil(z.l), Math.ceil(z.h)).data, l = []
            for (let k = 0; k < d.length; k += 4 * 7) l.push(luminance(d.subarray(k, k + 3)))
            l.sort((a, b) => a - b)
            const fond = l[Math.floor(l.length / 100)]
            return { ...z, contraste: (Math.max(fond, encre) + 0.05) / (Math.min(fond, encre) + 0.05) }
          })
        }, [png, zones, clip])
        for (const m of mesures) {
          const cle = `${id} : ${m.texte}`
          if (!resultat[cle] || m.contraste < resultat[cle].contraste) resultat[cle] = { contraste: Number(m.contraste.toFixed(2)), ecran: Number(e.toFixed(2)), min: m.grand ? 3 : 4.5 }
        }
      }
    }
  }
  return { width, resultat }
}))
await navigateur.close()
let echec = false
for (const { width, resultat } of pires) {
  console.log(`\n${width} px`)
  for (const [texte, { contraste, ecran, min }] of Object.entries(resultat)) {
    if (contraste < min) echec = true
    console.log(`${contraste < min ? 'ÉCHEC' : 'ok   '} ${String(contraste).padStart(5)} (min ${min}) à ${ecran} écran  ${texte}`)
  }
}
process.exitCode = echec ? 1 : 0
