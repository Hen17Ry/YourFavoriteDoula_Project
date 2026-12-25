import { describe, expect, it } from 'vitest'
import { BLOCS, BRUMES, brume, cadrage, DEBUTS, HAUT, LARGE, momentDuRecit, SCENES, TOTAL } from '../../design/app/facade3d/decoupage'
import textes from '../../design/i18n/locales/fr.json'

const LISTES = [['large', LARGE], ['haut', HAUT]] as const

describe('caméra du récit', () => {
  it.each(LISTES)('avance sans saut dans chaque passage (%s)', (_, cadres) => {
    const pas = 0.002
    for (const { debut, fin } of BLOCS) {
      let avant = [...cadrage(cadres, debut, [])]
      for (let t = debut + pas; t < fin; t += pas) {
        const cadre = [...cadrage(cadres, t, [])]
        expect(cadre.every(Number.isFinite), `t = ${t}`).toBe(true)
        // Moins de 6 cm pour un cinq-centième d'écran de défilement
        expect(Math.hypot(...[0, 1, 2].map(i => cadre[i]! - avant[i]!)), `t = ${t}`).toBeLessThan(0.06)
        avant = cadre
      }
    }
  })

  it.each(LISTES)('couvre chaque passage, dans l\'ordre (%s)', (_, cadres) => {
    expect(cadres).toHaveLength(BLOCS.length)
    cadres.forEach((liste, i) => {
      expect(liste[0]![0]).toBeCloseTo(BLOCS[i]!.debut)
      expect(liste.at(-1)![0]).toBeCloseTo(BLOCS[i]!.fin)
      const temps = liste.map(c => c[0])
      expect(temps).toEqual([...temps].sort((a, b) => a - b))
    })
    expect(DEBUTS).toHaveLength(SCENES.length)
    expect(BLOCS.at(-1)!.fin).toBeCloseTo(TOTAL)
  })
})

describe('moment du récit', () => {
  // Les sections de lecture ont une hauteur quelconque : chaque passage peut commencer n'importe où
  const hauts = [0, 20, 40]

  it('suit la page sans jamais reculer', () => {
    let avant = 0
    for (let y = 0; y < 50; y += 0.05) {
      const t = momentDuRecit(y, hauts)
      expect(t).toBeGreaterThanOrEqual(avant)
      avant = t
    }
    expect(momentDuRecit(0, hauts)).toBe(0)
    expect(avant).toBeCloseTo(TOTAL)
  })

  it('change de lieu seulement quand une section couvre l\'écran', () => {
    expect(momentDuRecit(18.9, hauts)).toBeCloseTo(BLOCS[0]!.fin)
    expect(momentDuRecit(19, hauts)).toBeCloseTo(BLOCS[1]!.debut)
    expect(momentDuRecit(20, hauts)).toBeCloseTo(BLOCS[1]!.haut)
  })
})

describe('textes du récit', () => {
  const recit = textes.design.recit as unknown as Record<string, Record<string, string>>

  it('restent assez longtemps pour être lus deux fois', () => {
    for (const { id, duree, temps } of SCENES) {
      for (const [i, [arrive, repart]] of temps.entries()) {
        const { lead, call, scroll, skip, ...histoire } = recit[id]!
        const phrases = temps.length > 1 ? [histoire[i + 1], histoire[`bulle${i + 1}`]] : Object.values(histoire)
        const mots = phrases.join(' ').split(/\s+/).filter(m => /\p{L}/u.test(m)).length
        const visible = Math.min(repart, duree) - Math.max(arrive, 0)
        // Le texte de l'aube est déjà là quand la scène arrive en haut de l'écran
        expect(visible, `${id}, texte ${i + 1}, ${mots} mots`).toBeGreaterThanOrEqual(Math.max(id === 'nuit' ? 1 : 1.2, id === 'nuit' ? 0 : mots * 0.125))
      }
    }
  })

  it('ne se croisent jamais', () => {
    for (const { temps } of SCENES) {
      for (let i = 1; i < temps.length; i++) expect(temps[i]![0] - temps[i - 1]![1]).toBeGreaterThanOrEqual(0.12)
    }
  })

  it('gardent une brume continue, sans retour en arrière dans le temps', () => {
    expect(BRUMES.map(b => b[0])).toEqual(BRUMES.map(b => b[0]).toSorted((a, b) => a - b))
    for (let t = 0; t <= TOTAL; t += 0.05) for (const c of [1, 2] as const) expect(Number.isFinite(brume(t, c))).toBe(true)
  })
})
