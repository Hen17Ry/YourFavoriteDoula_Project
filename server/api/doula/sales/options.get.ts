import { orUnavailable, requireRole } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'
import { listProposable } from '../../../utils/proposals'

/** Offres et groupes qu'une doula peut proposer. Du groupe d'une autre : dates, prénom de sa doula et places. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'DOULA')
  return orUnavailable(() => listProposable(usePrisma()))
})
