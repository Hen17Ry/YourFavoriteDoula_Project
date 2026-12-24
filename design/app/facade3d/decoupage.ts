/** Rythme et cadrages du récit. Voir docs/recit-facade.md. Axes : x à droite, y en haut, la rue vers +z. */

/** Hauteur de chaque scène, en écrans. La page (CSS) et la chronologie lisent ces mêmes valeurs. */
export const DUREES = [2.4, 2.6, 4.2, 2, 2, 3, 2] as const

export const DEBUTS = DUREES.map((_, i) => DUREES.slice(0, i).reduce((a, b) => a + b, 0))
export const TOTAL = DUREES.reduce((a, b) => a + b, 0) - 1

type Cadre = [t: number, x: number, y: number, z: number, cx: number, cy: number, cz: number, champ: number]

const at = (scene: number, part: number) => DEBUTS[scene - 1]! + part * DUREES[scene - 1]!

/** Écran large : le sujet est à droite, le texte à gauche. */
export const LARGE: Cadre[] = [
  [0, 5.2, 0.3, 13.2, -2.5, 2.0, 0, 32],
  [at(1, 0.62), 3.7, 0.75, 10.4, -1.95, 1.75, 0, 32],
  [at(2, 0.12), 1.0, 1.2, 6.5, -1.1, 1.4, 0, 33],
  [at(2, 0.54), 0.1, 1.32, 4.7, -0.8, 1.36, 0, 33],
  [at(2, 0.8), 0.2, 1.36, 1.25, 0.2, 1.34, -1, 40],
  [at(3, 0.0), 0.35, 1.5, -0.6, -1.4, 0.8, -2.5, 48],
  [at(3, 0.2), 0.3, 1.36, -0.72, -1.85, 0.5, -2.1, 44],
  [at(3, 0.38), 0.42, 1.14, -2.62, -0.24, 0.7, -4.2, 38],
  [at(3, 0.45), 0.36, 1.08, -2.8, -0.18, 0.69, -4.2, 38],
  [at(3, 0.56), -0.2, 1.28, -1.75, 0.6, 1.14, -4.4, 43],
  [at(3, 0.9), -0.12, 1.32, -1.62, 0.64, 1.16, -4.4, 43],
  [at(4, 0.02), -0.1, 1.35, -2.1, -1.5, 1.15, -4, 46],
  [at(4, 0.12), 0.1, 1.42, -2.5, -2.4, 1.3, -2.2, 50],
  [at(4, 0.24), 0.3, 1.47, -2.8, -1.4, 1.5, 0, 52],
  [at(4, 0.42), 0.4, 1.5, -2.7, 0.15, 1.55, 0, 48],
  [at(4, 0.75), 0.1, 1.55, -1.1, 0.4, 1.7, 9, 44],
  [at(5, 0.2), 0, 2.2, 0.9, 0.3, 2.2, 9, 58],
  [at(5, 0.8), 0, 3.4, -1.5, 0, 3.0, 9, 58],
  [at(6, 0.2), -1, 3.2, -4, -0.8, 3.0, 9, 44],
  [at(6, 0.85), -1, 3.9, -3, -0.8, 3.5, 9, 42],
  [at(7, 0.3), 0, 4.4, 4.6, -0.5, 4.4, 9, 36],
  [TOTAL, 0, 4.4, 6.4, -0.3, 4.4, 9, 38],
]

/** Écran vertical : le sujet est en bas, le texte au-dessus. */
export const HAUT: Cadre[] = [
  [0, 3.2, 1.2, 14.0, -0.1, 3.0, 0, 40],
  [at(1, 0.62), 2.2, 1.3, 10.5, -0.08, 2.5, 0, 40],
  [at(2, 0.12), 1.0, 1.4, 7.0, -0.03, 1.95, 0, 40],
  [at(2, 0.54), 0.3, 1.42, 5.4, -0.02, 1.86, 0, 40],
  [at(2, 0.8), 0.24, 1.36, 1.25, 0.24, 1.36, -1, 46],
  [at(3, 0.0), 0.5, 1.72, -0.5, -0.72, 1.1, -2.2, 62],
  [at(3, 0.2), 0.42, 1.62, -0.55, -0.86, 0.92, -2.1, 60],
  [at(3, 0.38), 0.36, 1.32, -2.62, 0.16, 0.92, -4.2, 50],
  [at(3, 0.45), 0.32, 1.26, -2.75, 0.16, 0.9, -4.2, 50],
  [at(3, 0.56), 0.5, 1.5, -1.35, 0.98, 1.36, -4.4, 52],
  [at(3, 0.9), 0.55, 1.5, -1.2, 1.0, 1.4, -4.4, 52],
  [at(4, 0.02), -0.1, 1.35, -2.1, -1.5, 1.15, -4, 46],
  [at(4, 0.12), 0.1, 1.42, -2.5, -2.4, 1.3, -2.2, 50],
  [at(4, 0.24), 0.3, 1.47, -2.8, -1.4, 1.5, 0, 52],
  [at(4, 0.42), 0.2, 1.5, -3.2, 0.05, 1.6, 0, 56],
  [at(4, 0.75), 0, 1.55, -1.2, 0.2, 2.2, 9, 56],
  [at(5, 0.2), 0, 2.2, 0.6, 0.2, 3.0, 9, 72],
  [at(5, 0.8), 0, 3.4, -2.5, 0, 4.2, 9, 66],
  [at(6, 0.2), 0, 3.2, -5, 0, 4.4, 9, 56],
  [at(6, 0.85), 0, 3.9, -4, 0, 4.8, 9, 56],
  [at(7, 0.3), 0, 4.4, 3.4, 0, 5.0, 9, 50],
  [TOTAL, 0, 4.4, 5.4, 0, 4.8, 9, 50],
]

/** Courbe continue qui passe par chaque cadre, sans à-coup ni dépassement. */
export function cadrage(cadres: Cadre[], t: number, out: number[]): number[] {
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
