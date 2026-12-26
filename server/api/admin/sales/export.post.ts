import { setHeader } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { exportSales } from '../../../utils/sales'

const schema = z.strictObject({ from: z.iso.date(), to: z.iso.date() }).refine(({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 366 * 24 * 60 * 60_000)

/** Relevé pour la comptabilité, sur un an au plus. Aucun nom de mère, aucun e-mail. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { from, to } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'exportByUser', userId)
    const end = new Date(`${to}T00:00:00Z`)
    end.setUTCDate(end.getUTCDate() + 1)
    const csv = await exportSales(usePrisma(), { from: new Date(`${from}T00:00:00Z`), to: end })
    setHeader(event, 'content-type', 'text/csv; charset=utf-8')
    setHeader(event, 'content-disposition', `attachment; filename="releve-${from}-${to}.csv"`)
    return csv
  })
})
