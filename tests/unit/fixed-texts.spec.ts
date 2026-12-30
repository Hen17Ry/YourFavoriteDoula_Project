import { describe, expect, it } from 'vitest'
import mails from '../../i18n/mails/fr.json'
import words from '../../i18n/pages/editeur.fr.json'
import { FIXED_TEXTS, getLineKinds, groupFixed } from '../../server/utils/contents/start'

describe('textes fixes montrés au relecteur, rangés par écran', () => {
  it.each(Object.keys(FIXED_TEXTS))('%s : aucune phrase ne manque, aucune n’apparaît deux fois', (key) => {
    const groups = groupFixed(key, FIXED_TEXTS[key]!), shown = groups.flatMap(({ title, lines }) => title ? [title, ...lines] : lines)
    expect([...shown].sort()).toEqual([...new Set(FIXED_TEXTS[key]!)].sort())
  })
  it('dit ce qui est un bouton ou un message d’erreur, et se tait sinon', () => {
    expect(getLineKinds(['Tout mettre en pause', 'Cochez la case pour enregistrer vos dates.', 'Sécurité'])['Tout mettre en pause']).toBe('button')
    expect(getLineKinds(['Sécurité', 'Une ancienne phrase.'])).toEqual({})
    // Assez de repères pour être utile : sinon, une clé a changé de nom
    expect(Object.keys(getLineKinds(FIXED_TEXTS['fixed:pause']!)).length).toBeGreaterThan(8)
  })
  it('montre aussi une phrase qui n’est plus dans le code', () => {
    expect(groupFixed('fixed:pause', ['Une ancienne phrase.'])).toEqual([{ title: null, lines: ['Une ancienne phrase.'] }])
  })
  it('dit avec un mot ce que chaque variable remplace', () => {
    const slots = Object.values(FIXED_TEXTS).flat().flatMap(line => [...line.matchAll(/\{(\w+)\}/g)].map(([, name]) => name!))
    expect(slots.filter(name => !(name in words.slots))).toEqual([])
  })
  it('un mot par variable d’e-mail, jamais deux fois le même : le chemin du retour est sûr', () => {
    const slots = [...JSON.stringify(mails).matchAll(/\{(\w+)\}/g)].map(([, name]) => name!), list = Object.values(words.slots)
    expect(slots.filter(name => !(name in words.slots))).toEqual([])
    expect(new Set(list).size).toBe(list.length)
  })
})
