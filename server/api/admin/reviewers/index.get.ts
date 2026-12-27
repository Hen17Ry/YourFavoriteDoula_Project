import { orUnavailable, requireRole } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'
import { listReviewers } from '../../../utils/reviewers'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(() => listReviewers(usePrisma()))
})
