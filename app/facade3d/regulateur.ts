export type Decision = 'rien' | 'netteté' | 'abandon'

const LOT = 45

/**
 * Baisse la netteté quand l'animation ralentit, puis renonce à la 3D si cela ne suffit pas.
 * Un appareil en économie d'énergie plafonne souvent à 30 images par seconde : si baisser la
 * netteté ne change rien, elle est rétablie et ce rythme devient la normale.
 */
export function creerRegulateur(netteteMax: number, netteteMin = 0.75) {
  let nettete = netteteMax
  let normale = 1000 / 60
  let essai: { moyenne: number, nettete: number } | undefined
  let cumul = 0, images = 0, lents = 0, demarrage = true

  return {
    get nettete() { return nettete },

    /** À appeler à chaque image, avec sa durée en millisecondes. */
    image(duree: number): Decision {
      if (duree > 400) return 'rien' // retour d'un onglet en arrière-plan
      cumul += duree
      if (++images < LOT) return 'rien'
      const moyenne = cumul / images
      cumul = images = 0
      if (demarrage) {
        demarrage = false
        return 'rien'
      }
      lents = moyenne > 48 ? lents + 1 : 0
      if (lents >= 4) return 'abandon'

      if (essai) {
        const { moyenne: avant, nettete: precedente } = essai
        essai = undefined
        if (moyenne > avant * 0.9 && avant < 36) {
          normale = avant
          nettete = precedente
          return 'netteté'
        }
      }
      if (moyenne > normale * 1.35 && nettete > netteteMin) {
        essai = { moyenne, nettete }
        nettete = Math.max(netteteMin, nettete * 0.65)
        return 'netteté'
      }
      return 'rien'
    },
  }
}
