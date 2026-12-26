import { z } from 'zod'
import { SALE_STATES } from '../../../../shared/utils/sales'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { listSales } from '../../../utils/sales'

const schema = z.strictObject({ state: z.enum([...SALE_STATES, 'todo']).optional(), page: z.coerce.number().int().min(0).max(10_000).default(0) })

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  const { state = null, page } = readQuery(event, schema)
  return orUnavailable(() => listSales(usePrisma(), { state, page }))
})
