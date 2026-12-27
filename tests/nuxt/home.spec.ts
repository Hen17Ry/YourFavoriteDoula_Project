import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import FacadeDoula from '~/components/facade/Doula.vue'
import HomePage from '~/pages/index.vue'

// Des prix que rien d'autre n'écrit : ils viennent donc bien de la réponse du serveur
registerEndpoint('/api/site', () => ({ contactEmail: 'bonjour@example.com', retentionDays: null, prices: { group: { amount: 15100, currency: 'EUR' }, solo: null } }))

describe('page d\'accueil', () => {
  it('affiche les textes du fichier de traduction, sans avis inventé', async () => {
    const page = await mountSuspended(HomePage)

    expect(page.get('h1').text()).toContain('Léa ne dort pas.')
    await vi.waitFor(() => expect(page.text()).toContain('151'))
    // Pas de prix dans la base : la ligne disparaît, plutôt qu'un prix inventé
    expect(page.findAll('.prix')).toHaveLength(1)
    // Une clé sans traduction s'afficherait telle quelle.
    expect(page.text()).not.toMatch(/landing\.|home\.|site\./)
    expect(page.find('.avis').exists()).toBe(false)
  })

  it('présente la doula en plusieurs paragraphes, et du texte reste du texte', async () => {
    const fiches = [{ id: 'a', firstName: 'Awa', portrait: { file: 'a', alt: 'Un aplat rose', width: 800, height: 1000 }, intro: 'Un.\n\n<b>Deux.</b>', path: 'Trois.', training: null, languages: ['fr' as const], love: 'Quatre.' }]
    const section = await mountSuspended(FacadeDoula, { props: { fiches } })

    expect(section.findAll('.intro p').map(p => p.text())).toEqual(['Un.', '<b>Deux.</b>'])
    expect(section.find('.intro b').exists()).toBe(false)
  })
})
