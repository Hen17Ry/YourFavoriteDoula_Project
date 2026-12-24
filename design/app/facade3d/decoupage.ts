/** Rythme et cadrages du récit. Voir docs/recit-facade.md. Axes : x à droite, y en haut, la rue vers +z. */

/**
 * Durées en écrans de défilement. `bloc` : passage en 3D auquel la scène appartient. Entre deux blocs,
 * des sections de lecture couvrent l'image. `temps` : moment où chaque texte arrive et repart, compté
 * depuis le début de la scène.
 */
export const SCENES = [
  { id: 'nuit', bloc: 0, duree: 1.6, temps: [[-1, 1.2]] },
  { id: 'rideau', bloc: 0, duree: 2, temps: [[-0.05, 0.85], [0.95, 1.65]] },
  { id: 'chambre', bloc: 0, duree: 3.3, temps: [[0.1, 1], [1.15, 2.05], [2.3, 3.15]] },
  { id: 'reponse', bloc: 0, duree: 1.6, temps: [[0.1, 0.6], [0.7, 1.5]] },
  { id: 'autres', bloc: 0, duree: 2, temps: [[0.1, 1.7]] },
  { id: 'aube', bloc: 1, duree: 2.2, temps: [[-1, 1.9]] },
  { id: 'matin', bloc: 2, duree: 2.4, temps: [[-1, 9]] },
] as const

/** Début de chaque scène. Un écran sépare deux blocs de part et d'autre : la section qui couvre, puis celle qui découvre. */
export const DEBUTS = SCENES.reduce<number[]>((debuts, scene, i) => {
  const avant = SCENES[i - 1]
  debuts.push(avant ? debuts[i - 1]! + avant.duree + (avant.bloc === scene.bloc ? 0 : 2) : 0)
  return debuts
}, [])
export const TOTAL = DEBUTS.at(-1)! + SCENES.at(-1)!.duree + 1

/** Bornes de chaque bloc : `haut`, quand son bord arrive en haut de l'écran ; `fin`, quand il est recouvert. */
export const BLOCS = [0, 1, 2].map((bloc) => {
  const siennes = SCENES.map((s, i) => ({ ...s, debut: DEBUTS[i]! })).filter(s => s.bloc === bloc)
  const haut = siennes[0]!.debut
  return { haut, debut: bloc ? haut - 1 : 0, fin: siennes.at(-1)!.debut + siennes.at(-1)!.duree + 1 }
})

/** Moment du récit pour une position de la page. Tout est en écrans ; `hauts` : position de chaque bloc. */
export function momentDuRecit(y: number, hauts: number[]): number {
  let bloc = 0
  while (bloc < BLOCS.length - 1 && y >= hauts[bloc + 1]! - 1) bloc++
  const { haut, debut, fin } = BLOCS[bloc]!
  return Math.min(fin, Math.max(debut, haut + y - hauts[bloc]!))
}

export type Cadre = [t: number, x: number, y: number, z: number, cx: number, cy: number, cz: number, champ: number]

const at = (scene: number, ecran: number) => DEBUTS[scene - 1]! + ecran

/** Écran large. Une liste par bloc : la caméra change de lieu pendant qu'une section la couvre. */
export const LARGE: Cadre[][] = [[
  [0, 1.2, 0.9, 23, -3.1, 1.0, 0, 31],
  [at(1, 1.2), 1.0, 1.3, 13, -1.5, 1.5, 0, 31],
  [at(2, 0.2), 0.9, 1.3, 6.6, -0.95, 1.4, 0, 32],
  [at(2, 1.2), 0.2, 1.34, 4.4, -0.7, 1.36, 0, 32],
  [at(2, 1.85), 0.2, 1.36, 1.25, 0.2, 1.34, -1, 40],
  [at(3, 0.15), 0.35, 1.5, -0.6, -1.4, 0.8, -2.5, 48],
  [at(3, 0.9), 0.3, 1.36, -0.72, -1.85, 0.5, -2.1, 44],
  [at(3, 1.3), 0.42, 1.14, -2.62, -0.24, 0.7, -4.2, 38],
  [at(3, 1.85), 0.36, 1.08, -2.8, -0.18, 0.69, -4.2, 38],
  // Derrière elle, puis la lampe, puis la fenêtre : on suit la lumière, jamais un mur vide
  [at(3, 2.4), -0.15, 1.36, -1.3, 0.62, 0.98, -4.4, 44],
  [at(3, 3.0), -0.1, 1.38, -1.25, 0.8, 1.0, -4.4, 44],
  [at(3, 3.25), 0, 1.42, -1.7, 2.3, 1.2, -2.0, 48],
  [at(4, 0.1), 0.2, 1.48, -2.5, 0.75, 1.45, -0.3, 52],
  [at(4, 0.6), 0.35, 1.5, -2.5, 0.0, 1.55, 0, 47],
  [at(4, 1.4), 0.1, 1.55, -1.1, 0.4, 1.7, 9, 44],
  [at(5, 0.4), 0, 2.2, 0.9, 0.3, 2.2, 9, 58],
  // La section suivante commence dans ce rideau
  [at(5, 1.5), 0, 3.4, -1.5, 0, 3.0, 9, 58],
  [at(5, 2.1), 0, 4.4, 6.6, 0, 4.4, 9, 40],
  [at(5, 3), 0, 4.4, 7.9, 0, 4.4, 9, 40],
], [
  [at(6, -1), 1.4, 3.2, -4, 1.5, 3.0, 9, 44],
  [at(6, 2), 1.4, 3.7, -2, 1.5, 3.4, 9, 42],
  [at(6, 3.2), 0, 1.6, 1, 0, 1.4, 9, 42],
], [
  [at(7, -1), 1.1, 4.4, 2.6, 1.0, 4.45, 9, 36],
  [at(7, 1.2), 0.9, 4.4, 4.3, 0.95, 4.45, 9, 36],
  [at(7, 2.2), -1, -3.6, 0.5, -0.4, -4, 9, 50],
  [at(7, 3.4), -1, -4, 0, -0.4, -4.2, 9, 50],
]]

/** Écran vertical : le texte en haut, le sujet en bas. */
export const HAUT: Cadre[][] = [[
  [0, 0.6, 3.4, 24, -0.4, 6.1, 0, 42],
  [at(1, 1.2), 0.9, 1.8, 13, -0.1, 3.3, 0, 40],
  [at(2, 0.2), 0.8, 1.4, 7.0, -0.03, 1.95, 0, 40],
  [at(2, 1.2), 0.3, 1.42, 5.2, -0.02, 1.86, 0, 40],
  [at(2, 1.85), 0.24, 1.36, 1.25, 0.24, 1.36, -1, 46],
  [at(3, 0.15), 0.5, 1.72, -0.5, -0.72, 1.1, -2.2, 62],
  [at(3, 0.9), 0.42, 1.66, -0.5, -0.98, 0.78, -2.05, 62],
  [at(3, 1.3), 0.36, 1.32, -2.62, 0.16, 0.92, -4.2, 50],
  [at(3, 1.85), 0.32, 1.26, -2.75, 0.16, 0.9, -4.2, 50],
  [at(3, 2.4), 0.3, 1.5, -0.6, 1.42, 1.3, -4.4, 54],
  [at(3, 3.0), 0.34, 1.5, -0.55, 1.5, 1.3, -4.4, 54],
  [at(3, 3.25), 0.1, 1.48, -1.7, 2.3, 1.3, -1.9, 56],
  [at(4, 0.1), 0.1, 1.49, -2.9, 0.55, 1.55, -0.3, 57],
  [at(4, 0.6), 0.3, 1.5, -3.2, -0.05, 1.6, 0, 56],
  [at(4, 1.4), 0.1, 1.55, -1.2, -2.0, 2.2, 9, 56],
  [at(5, 0.4), 0, 2.2, 0.6, 0.2, 3.0, 9, 72],
  [at(5, 1.5), 0, 3.4, -2.5, 0, 4.2, 9, 66],
  [at(5, 2.1), 0, 4.4, 6.2, 0, 4.4, 9, 50],
  [at(5, 3), 0, 4.4, 7.6, 0, 4.4, 9, 50],
], [
  [at(6, -1), 0, 3.2, -5, 0, 4.4, 9, 56],
  [at(6, 2), 0, 3.9, -4, 0, 4.8, 9, 56],
  [at(6, 3.2), 0, 1.6, 1, 0, 1.4, 9, 56],
], [
  [at(7, -1), 0, 4.4, 1.5, 0, 5.0, 9, 50],
  [at(7, 1.2), 0, 4.4, 3.4, 0, 5.0, 9, 50],
  [at(7, 2.2), -2, -3.6, 0.5, -2.3, -3.4, 9, 60],
  [at(7, 3.4), -2, -4, 0, -2.3, -3.6, 9, 60],
]]

/** Courbe continue qui passe par chaque cadre, sans à-coup ni dépassement. */
export function cadrage(blocs: Cadre[][], t: number, out: number[]): number[] {
  const cadres = blocs.findLast((_, i) => t >= BLOCS[i]!.debut) ?? blocs[0]!
  const n = cadres.length
  let i = 0
  while (i < n - 2 && t > cadres[i + 1]![0]) i++
  const a = cadres[i]!, b = cadres[i + 1]!
  const h = b[0] - a[0]
  const u = Math.min(1, Math.max(0, (t - a[0]) / h))
  const pente = (k: number, c: number) => {
    if (k === 0 || k === n - 1) return 0
    const p = cadres[k - 1]!, q = cadres[k]!, r = cadres[k + 1]!
    const d1 = (q[c]! - p[c]!) / (q[0] - p[0]), d2 = (r[c]! - q[c]!) / (r[0] - q[0])
    return d1 * d2 <= 0 ? 0 : (2 * d1 * d2) / (d1 + d2)
  }
  const u2 = u * u, u3 = u2 * u
  for (let c = 1; c < 8; c++) {
    out[c - 1] = (2 * u3 - 3 * u2 + 1) * a[c]! + (u3 - 2 * u2 + u) * h * pente(i, c)
      + (3 * u2 - 2 * u3) * b[c]! + (u3 - u2) * h * pente(i + 1, c)
  }
  return out
}
