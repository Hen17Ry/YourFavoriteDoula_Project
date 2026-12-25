import { getHomePath } from '#shared/utils/paths'

/**
 * Adresse de l'espace d'une personne déjà connectée. Le serveur le sait avant d'envoyer la page :
 * la navbar arrive juste du premier coup. En cas de panne, elle propose simplement de se connecter.
 */
export function useSpacePath() {
  const { data } = useAsyncData('space-path', async () => {
    const { stage, role } = await getStatus().catch(() => ({ stage: null, role: null }))
    return stage === 'full' && role ? getHomePath(role) : ''
  })
  return computed(() => data.value || undefined)
}
