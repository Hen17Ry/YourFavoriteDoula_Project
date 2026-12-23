import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import HomePage from '~/pages/index.vue'

describe('page d\'accueil', () => {
  it('affiche les textes du fichier de traduction', async () => {
    const page = await mountSuspended(HomePage)

    expect(page.get('h1').text()).toBe('YourFavouriteDoula')
    expect(page.text()).toContain('Prépare ton après-naissance et ne le traverse pas seule.')
    // Une clé sans traduction s'afficherait telle quelle.
    expect(page.text()).not.toContain('home.')
  })
})
