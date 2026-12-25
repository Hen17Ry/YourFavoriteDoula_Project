import { requireRole } from '../../utils/auth'

/** Accueil de la doula. Vide pour l'instant : seulement son prénom. */
export default defineEventHandler(async (event) => {
  const { firstName } = await requireRole(event, 'DOULA', 'ADMIN')
  return { firstName }
})
