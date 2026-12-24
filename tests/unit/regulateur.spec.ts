import { describe, expect, it } from 'vitest'
import { creerRegulateur } from '../../design/app/facade3d/regulateur'

/** Simule un appareil : la durée d'une image dépend de la netteté. */
function simuler(duree: (nettete: number) => number, images = 900) {
  const regulateur = creerRegulateur(1.75)
  for (let i = 0; i < images; i++) {
    if (regulateur.image(duree(regulateur.nettete)) === 'abandon') return 'abandon'
  }
  return regulateur.nettete
}

describe('qualité adaptative', () => {
  it('ne touche à rien à 60 images par seconde', () => expect(simuler(() => 16.7)).toBe(1.75))
  it('garde la netteté quand l\'appareil plafonne à 30 images par seconde', () => expect(simuler(() => 33.3)).toBe(1.75))
  it('baisse la netteté si cela accélère l\'animation', () => {
    const nettete = simuler(n => Math.max(16.7, 14 * n * n))
    expect(nettete).toBeLessThan(1.75)
    expect(nettete).toBeGreaterThanOrEqual(0.75)
  })
  it('revient aux images fixes si l\'appareil ne suit pas', () => expect(simuler(() => 80)).toBe('abandon'))
  it('ignore le retour d\'un onglet en arrière-plan', () => expect(creerRegulateur(1.75).image(60_000)).toBe('rien'))
})
