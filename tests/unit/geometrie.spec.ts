import { describe, expect, it } from 'vitest'
import { desserrer } from '../../design/app/facade3d/geometrie'

/** La même écriture que `serrer`, dans assemble.py. */
function serrer(valeurs: number[], composantes: number, poids: number) {
  const n = valeurs.length / composantes, octets = new Uint8Array(valeurs.length * poids)
  for (let c = 0; c < composantes; c++) {
    let avant = 0
    for (let i = 0; i < n; i++) {
      const v = valeurs[i * composantes + c]!
      const d = poids === 2 ? ((v - avant) << 16) >> 16 : (v - avant) | 0
      avant = v
      const z = ((d << 1) ^ (d >> 31)) >>> 0
      for (let o = 0; o < poids; o++) octets[c * n + i + o * valeurs.length] = (z >>> (8 * o)) & 255
    }
  }
  return octets
}

describe('géométrie compressée', () => {
  it('retrouve chaque valeur sur 16 bits, bords compris', () => {
    const v = [0, 65535, 65535, 0, 12, 40000, 32768, 32767, 1]
    expect([...desserrer(serrer(v, 3, 2), 3, 3, false)]).toEqual(v)
  })

  it('retrouve les grands index et laisse la place d\'une composante', () => {
    const v = [70000, 3, 99999, 0]
    expect([...desserrer(serrer(v, 1, 4), 4, 1, true)]).toEqual(v)
    expect([...desserrer(serrer([1, 2, 3, 4], 2, 2), 2, 2, false, 3)]).toEqual([1, 2, 0, 3, 4, 0])
  })
})
