/**
 * Relit une suite de nombres rangée pour bien se compresser : chaque valeur est l'écart avec la précédente,
 * et les octets de poids faible, puis fort, sont groupés. Voir `serrer` dans assemble.py.
 */
export function desserrer(octets: Uint8Array, nombre: number, composantes: number, large: boolean, sortie = composantes) {
  const total = nombre * composantes, poids = large ? 4 : 2
  const out = new (large ? Uint32Array : Uint16Array)(nombre * sortie)
  for (let c = 0; c < composantes; c++) {
    let valeur = 0
    for (let i = 0, k = c * nombre; i < nombre; i++, k++) {
      let z = 0
      for (let o = 0; o < poids; o++) z |= octets[k + o * total]! << (8 * o)
      valeur += (z >>> 1) ^ -(z & 1)
      out[i * sortie + c] = valeur
    }
  }
  return out
}
