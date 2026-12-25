import { describe, expect, it } from 'vitest'
import { callNoteSchema } from '../../shared/utils/calls'

describe('mot d\'annulation d\'une doula', () => {
  it.each(['', 'Je suis désolée, choisis une autre heure.', 'Demain à 14.30 ? Oui...', 'À très vite ❤️', 'C’est l’été, on se rappelle.'])('« %s » passe', (note) => {
    expect(callNoteSchema.safeParse(note).success).toBe(true)
  })

  it.each([
    'https://piege.fr', 'www.piege.fr', 'piege.fr', 'piege.fr/visio', 'moi@piege.fr', '<b>', 'va sur 185.12.4.9', 'va sur xn--pige-9oa.fr',
    'piege\u3002fr', 'piege\uFF0Efr', 'piege\uFF61fr', '\uFF50\uFF49\uFF45\uFF47\uFF45\uFF0E\uFF46\uFF52', 'piege\u2024fr', 'piege.\u0301fr',
    'piege.\u200Bfr', 'piege\u00AD.fr', 'pie\u202Ege.fr', 'https:\uFF0F\uFF0Fpiege', '(piege).fr', 'moi\uFF20piege', 'x'.repeat(201),
  ])('« %s » est refusé', (note) => {
    expect(callNoteSchema.safeParse(note).success).toBe(false)
  })

  it('garde le texte sous sa forme simple', () => {
    expect(callNoteSchema.parse('  De\u0301sole\u0301e ')).toBe('Désolée')
  })
})
