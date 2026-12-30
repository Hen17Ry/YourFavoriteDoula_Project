import { z } from 'zod'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readZone } from '../../utils/admin'
import { readQuery } from '../../utils/input'
import { listMothers, MOTHER_STATES } from '../../utils/people'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ state: z.enum(MOTHER_STATES).optional(), page: z.coerce.number().int().min(1).max(10_000).optional() })

/** Toutes les mères : leur doula et leur formule. Ni adresse, ni date de grossesse, ni message, ni pause. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const query = readQuery(event, schema)
  return orUnavailable(async () => ({ zone: await readZone(usePrisma(), userId), ...await listMothers(usePrisma(), query) }))
})
