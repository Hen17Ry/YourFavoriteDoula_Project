/** Rythme et cadrages du récit. Voir docs/recit-facade.md. Axes : x à droite, y en haut, la rue vers +z. */

/**
 * Durées en écrans de défilement. `bloc` : passage en 3D auquel la scène appartient. Entre deux blocs,
 * des sections de lecture couvrent l'image. `temps` : moment où chaque texte arrive et repart, compté
 * depuis le début de la scène.
 */
export const SCENES = [
  { id: 'nuit', bloc: 0, duree: 1.9, temps: [[-1, 1.1]] },
  { id: 'rideau', bloc: 0, duree: 3, temps: [[0.05, 1.3], [1.45, 2.7]] },
  { id: 'chambre', bloc: 0, duree: 3.1, temps: [[0.25, 1.5], [1.7, 2.95]] },
  { id: 'message', bloc: 0, duree: 3.4, temps: [[0.1, 2.7]] },
  { id: 'autres', bloc: 0, duree: 3.2, temps: [[0.45, 2.8]] },
  { id: 'aube', bloc: 1, duree: 6, temps: [[-1, 2.5], [4.25, 5.75]] },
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
  [at(1, 1.5), 1.0, 1.3, 13, -1.5, 1.5, 0, 31],
  [at(2, 0.3), 0.7, 1.3, 7.2, -1.05, 1.4, 0, 32],
  [at(2, 2.15), 0.2, 1.34, 5.2, -0.85, 1.36, 0, 32],
  [at(2, 2.75), 0.2, 1.36, 1.25, 0.2, 1.34, -1, 40],
  [at(3, 0.1), 0.3, 1.4, -0.9, -0.5, 0.86, -3.2, 44],
  [at(3, 0.5), 0.3, 1.24, -2.45, -0.1, 0.98, -4.2, 42],
  [at(3, 1.45), 0.26, 1.2, -2.6, -0.06, 0.97, -4.2, 42],
  // Derrière elle, puis par-dessus son épaule
  [at(3, 2.0), -0.15, 1.36, -1.3, 0.62, 0.98, -4.4, 44],
  [at(3, 2.95), -0.02, 1.38, -1.3, 0.72, 1.0, -4.4, 43],
  [at(4, 0.45), 1.12, 1.5, -2.12, 1.05, 1.0, -4.0, 42],
  [at(4, 2.4), 1.18, 1.48, -2.2, 1.12, 1.0, -4.0, 40],
  // La lampe, puis la fenêtre : on suit la lumière, jamais un mur vide
  [at(4, 2.8), 0.7, 1.46, -2.3, 2.3, 1.2, -1.9, 48],
  [at(4, 3.1), 0.35, 1.5, -2.5, 0.6, 1.5, -0.3, 50],
  [at(5, 0.1), 0.2, 1.7, -0.6, 0.8, 1.8, 9, 50],
  [at(5, 0.8), 3.6, 3.3, -1.6, 4.6, 3.6, 9, 56],
  // La section suivante commence dans ce rideau
  [at(5, 2.75), 3.8, 3.9, -1.2, 4.6, 4.1, 9, 55],
  [at(5, 3.2), 0, 4.4, 6.6, 0, 4.4, 9, 40],
  [at(5, 4.2), 0, 4.4, 7.9, 0, 4.4, 9, 40],
], [
  [at(6, -1), 1.12, 1.5, -2.12, 1.05, 1.0, -4.0, 42],
  [at(6, 2.4), 1.18, 1.48, -2.2, 1.12, 1.0, -4.0, 40],
  [at(6, 2.85), 0.7, 1.46, -2.3, 2.3, 1.2, -1.9, 48],
  [at(6, 3.15), 0.35, 1.5, -2.5, 0.3, 1.5, -0.3, 50],
  // La doula, à sa table
  [at(6, 3.5), -2.6, 1.6, 2.0, -4.5, 1.45, 9, 34],
  [at(6, 3.95), -3.3, 1.6, 3.2, -4.75, 1.45, 9, 32],
  [at(6, 4.5), 2.2, 3.1, -2, 2.6, 3.3, 9, 50],
  [at(6, 5.8), 2.2, 3.3, -1.5, 2.6, 3.4, 9, 50],
  [at(6, 7), 0, 1.6, 1, 0, 1.4, 9, 42],
], [
  [at(7, -1), 1.1, 4.4, 2.6, 1.0, 4.45, 9, 36],
  [at(7, 1.2), 0.9, 4.4, 4.3, 0.95, 4.45, 9, 36],
  [at(7, 2.2), -1, -3.6, 0.5, -0.4, -4, 9, 50],
  [at(7, 3.4), -1, -4, 0, -0.4, -4.2, 9, 50],
]]

/** Écran vertical : le texte en haut, le sujet en bas. */
export const HAUT: Cadre[][] = [[
  [0, 0.6, 3.6, 24, -0.4, 7.3, 0, 43],
  [at(1, 1.5), 0.9, 1.8, 13, -0.1, 3.3, 0, 40],
  [at(2, 0.3), 0.8, 1.4, 7.4, -0.03, 2.1, 0, 40],
  [at(2, 2.15), 0.3, 1.42, 5.7, -0.02, 2.0, 0, 40],
  [at(2, 2.75), 0.24, 1.36, 1.25, 0.24, 1.36, -1, 46],
  [at(3, 0.1), 0.4, 1.5, -0.9, -0.3, 1.1, -3.2, 58],
  [at(3, 0.5), 0.36, 1.32, -2.62, 0.16, 1.0, -4.2, 50],
  [at(3, 1.45), 0.32, 1.28, -2.75, 0.16, 0.98, -4.2, 50],
  [at(3, 2.0), 0.35, 1.78, -1.05, 1.32, 1.28, -4.4, 56],
  [at(3, 2.95), 0.45, 1.76, -1.1, 1.36, 1.28, -4.4, 56],
  [at(4, 0.45), 1.42, 1.52, -1.86, 1.42, 1.22, -4.0, 56],
  [at(4, 2.4), 1.44, 1.5, -1.95, 1.44, 1.22, -4.0, 55],
  [at(4, 2.8), 0.8, 1.48, -2.1, 2.3, 1.3, -1.9, 56],
  [at(4, 3.1), 0.2, 1.5, -2.9, 0.4, 1.55, -0.3, 57],
  [at(5, 0.1), 0.1, 1.7, -0.6, 0.4, 2.4, 9, 60],
  [at(5, 0.8), 1.2, 4.6, -2.6, 1.2, 7.4, 9, 64],
  [at(5, 2.75), 1.2, 5.0, -2.2, 1.2, 7.4, 9, 62],
  [at(5, 3.2), 0, 4.4, 6.2, 0, 4.4, 9, 50],
  [at(5, 4.2), 0, 4.4, 7.6, 0, 4.4, 9, 50],
], [
  [at(6, -1), 1.42, 1.52, -1.86, 1.42, 1.22, -4.0, 56],
  [at(6, 2.4), 1.44, 1.5, -1.95, 1.44, 1.22, -4.0, 55],
  [at(6, 2.85), 0.8, 1.48, -2.1, 2.3, 1.3, -1.9, 56],
  [at(6, 3.15), 0.2, 1.5, -2.9, 0.2, 1.55, -0.3, 57],
  [at(6, 3.5), -2.8, 1.6, 2.0, -4.7, 1.45, 9, 46],
  [at(6, 3.95), -3.6, 1.6, 3.2, -4.8, 1.45, 9, 42],
  [at(6, 4.5), 0, 3.8, -4.4, 0, 5.4, 9, 58],
  [at(6, 5.8), 0, 3.9, -4, 0, 5.4, 9, 57],
  [at(6, 7), 0, 1.6, 1, 0, 1.4, 9, 56],
], [
  [at(7, -1), 0, 4.4, 1.5, 0, 5.0, 9, 50],
  [at(7, 1.2), 0, 4.4, 3.4, 0, 5.0, 9, 50],
  [at(7, 2.2), -2, -3.6, 0.5, -2.3, -3.4, 9, 60],
  [at(7, 3.4), -2, -4, 0, -2.3, -3.6, 9, 60],
]]

/**
 * Où commence la brume, en mètres : elle laisse une zone calme pour les mots, sans rien poser sur l'image.
 * Écran large : sur le côté gauche. Écran vertical : au-dessus. `large` puis `haut`.
 */
export const BRUMES: [t: number, large: number, haut: number][] = [
  [0, 7.6, 3.6], [at(1, 0.3), 5.6, 3.4], [at(1, 0.8), 3.1, 3.0], [at(1, 1.2), 2.9, 2.8], [at(2, 0.1), 1.1, 2.1], [at(2, 2.3), 0.9, 1.9], [at(2, 2.75), 12, 12],
  [at(5, 0.05), 9, 12], [at(5, 0.45), 6.4, 8.4], [at(5, 2.95), 6.4, 8.4], [at(5, 3.2), 12, 14], [at(6, 3.5), 12, 14],
  [at(6, 4.2), 3.6, 6.2], [at(6, 5.7), 3.6, 6.2], [at(6, 6.4), 12, 14], [at(7, -1), 0.7, 5.5], [at(7, 1.2), 0.7, 5.5], [at(7, 2.2), 1.4, -2.1], [at(7, 3.4), 1.4, -2.1],
]

export function brume(t: number, colonne: 1 | 2): number {
  const i = Math.max(1, BRUMES.findIndex(b => b[0] >= t))
  const a = BRUMES[t > BRUMES.at(-1)![0] ? BRUMES.length - 1 : i - 1]!, b = BRUMES[t > BRUMES.at(-1)![0] ? BRUMES.length - 1 : i]!
  const u = b[0] === a[0] ? 0 : Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])))
  return a[colonne] + (b[colonne] - a[colonne]) * u * u * (3 - 2 * u)
}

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
