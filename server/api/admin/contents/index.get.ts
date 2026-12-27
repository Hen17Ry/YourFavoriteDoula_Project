import { orUnavailable, requireRole } from '../../../utils/auth'
import { listContents } from '../../../utils/contents/tasks'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => (await listContents(usePrisma())).map(({ id, kind, domain, name, state, isOnline, hasChanges, isEmpty, isOld, savedAt, firstOnlineAt }) => ({ id, kind, domain, name, state, isOnline, hasChanges, isEmpty, isOld, savedAt, wasOnline: firstOnlineAt !== null })))
})
