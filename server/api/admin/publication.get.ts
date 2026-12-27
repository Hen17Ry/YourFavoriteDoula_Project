import { orUnavailable, requireRole } from '../../utils/auth'
import { readPublication } from '../../utils/contents/tasks'
import { usePrisma } from '../../utils/prisma'
import { getCodeIssues } from '../../utils/publishable'

/** « Avant de publier » : la même liste que « pnpm check:publication ». */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(() => readPublication(usePrisma(), getCodeIssues()))
})
