import { describe, expect, it } from 'vitest'
import { countPages } from '../../shared/utils/pages'

const stack = (...heights: number[]) => {
  let top = 0
  return heights.map((height, index) => ({ key: String(index), top, bottom: top += height }))
}
describe('nombre de pages d\'une feuille', () => {
  it.each([
    [[100, 200, 300], 1], [[300, 300, 300, 200], 2], [[320, 320, 320, 320], 2],
    // Un bloc court ne se coupe pas : il laisse un blanc et passe à la suivante
    [[320, 320, 330, 330, 330], 2], [[330, 330, 330, 20], 2],
    // Une longue réponse continue d'une page à l'autre
    [[100, 1500], 2], [[100, 2000], 3], [[1000], 1], [[1010], 2],
  ])('%j sur des pages de 1000 : %i', (heights, pages) => {
    expect(countPages(stack(...heights), 1000, 20)).toBe(pages)
  })
  it('rien à imprimer', () => expect(countPages([], 1000, 20)).toBe(1))
})
