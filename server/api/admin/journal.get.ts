import { z } from 'zod'
import { readZone } from '../../utils/admin'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { listEvents } from '../../utils/journal'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ before: z.uuid().optional() })

/** Lecture seulement. Aucune route ne modifie ni n'efface le journal, et la base le refuse. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { before } = readQuery(event, schema)
  return orUnavailable(async () => ({ timezone: await readZone(usePrisma(), userId), ...await listEvents(usePrisma(), before) }))
})
