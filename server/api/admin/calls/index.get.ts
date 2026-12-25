import { z } from 'zod'
import { readZone } from '../../../utils/admin'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { listAllCalls } from '../../../utils/calls'
import { readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({
  period: z.enum(['upcoming', 'past']).default('upcoming'),
  doulaId: z.uuid().optional(),
  status: z.enum(['BOOKED', 'COMPLETED', 'NO_SHOW', 'CANCELLED']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
})

/** Tous les appels : heure, prénom, doula et état. Ni e-mail, ni numéro. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const filter = readQuery(event, schema)
  return orUnavailable(async () => {
    const db = usePrisma()
    const doulas = await db.user.findMany({ where: { role: 'DOULA', staffStatus: { not: 'INVITED' } }, orderBy: [{ firstName: 'asc' }, { id: 'asc' }], select: { id: true, firstName: true } })
    return { timezone: await readZone(db, userId), doulas, ...await listAllCalls(db, filter) }
  })
})
