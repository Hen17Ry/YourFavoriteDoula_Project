import { describe, expect, it } from 'vitest'
import { cadrage, DEBUTS, DUREES, HAUT, LARGE, TOTAL } from '../../design/app/facade3d/decoupage'

describe('caméra du récit', () => {
  it.each([['large', LARGE], ['haut', HAUT]])('avance sans saut (%s)', (_, cadres) => {
    const pas = 0.002
    let avant = [...cadrage(cadres, 0, [])]
    for (let t = pas; t <= TOTAL; t += pas) {
      const cadre = [...cadrage(cadres, t, [])]
      expect(cadre.every(Number.isFinite), `t = ${t}`).toBe(true)
      // Moins de 6 cm pour un cinq-centième d'écran de défilement
      expect(Math.hypot(...[0, 1, 2].map(i => cadre[i]! - avant[i]!)), `t = ${t}`).toBeLessThan(0.06)
      avant = cadre
    }
  })

  it('couvre tout le récit, dans l\'ordre', () => {
    expect(DEBUTS).toHaveLength(DUREES.length)
    for (const cadres of [LARGE, HAUT]) {
      expect(cadres[0]![0]).toBe(0)
      expect(cadres.at(-1)![0]).toBe(TOTAL)
      const temps = cadres.map(c => c[0])
      expect(temps).toEqual([...temps].sort((a, b) => a - b))
    }
  })
})
