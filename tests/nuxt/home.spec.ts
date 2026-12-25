import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import FacadeDoula from '~/components/facade/Doula.vue'
import HomePage from '~/pages/index.vue'

describe('page d\'accueil', () => {
  it('affiche les textes du fichier de traduction, sans avis inventé', async () => {
    const page = await mountSuspended(HomePage)

    expect(page.get('h1').text()).toContain('Léa ne dort pas.')
    expect(page.text()).toContain('149')
    // Une clé sans traduction s'afficherait telle quelle.
    expect(page.text()).not.toMatch(/landing\.|home\.|site\./)
    expect(page.find('.avis').exists()).toBe(false)
  })

  it('présente la doula en plusieurs paragraphes, et du texte reste du texte', async () => {
    const fiche = { portrait: null, name: 'A B', intro: 'Un.\n\n<b>Deux.</b>', path: 'Trois.', training: null }
    const section = await mountSuspended(FacadeDoula, { props: { fiche } })

    expect(section.findAll('.intro p').map(p => p.text())).toEqual(['Un.', '<b>Deux.</b>'])
    expect(section.find('.intro b').exists()).toBe(false)
  })
})
