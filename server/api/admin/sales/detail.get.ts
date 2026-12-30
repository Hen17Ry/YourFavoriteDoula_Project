import { createError } from 'h3'
import { z } from 'zod'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { listBookableDoulas, tellApart } from '../../../utils/doulas'
import { readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { readSale } from '../../../utils/sales'

const schema = z.strictObject({ id: z.uuid() })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = readQuery(event, schema)
  return orUnavailable(async () => {
    const db = usePrisma()
    const sale = await readSale(db, id)
    if (!sale) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    const { timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
    return { sale, timezone, doulas: sale.enrollmentId ? await tellApart(db, await listBookableDoulas(db)) : [] }
  })
})
