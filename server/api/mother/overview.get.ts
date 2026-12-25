import { requireRole } from '../../utils/auth'

/** Accueil de la mère. Vide pour l'instant : seulement son prénom. */
export default defineEventHandler(async (event) => {
  const { firstName } = await requireRole(event, 'MOTHER')
  return { firstName }
})
