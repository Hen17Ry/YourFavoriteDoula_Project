import { withdrawHealthConsent } from '../../utils/account'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'

/** Retire l'accord pour les données de santé et efface les dates. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await withdrawHealthConsent(usePrisma(), userId)
    return { ok: true }
  })
})
