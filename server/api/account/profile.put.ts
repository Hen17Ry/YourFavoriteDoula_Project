import { z } from 'zod'
import { COUNTRIES, normalizeTimeZone } from '../../../shared/utils/places'
import { enforceLimit, orUnavailable, requireUser } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({
  firstName: z.string().trim().min(1).max(50).regex(/^[^\p{C}<>]*$/u),
  locale: z.enum(['FR', 'EN']),
  country: z.string().refine(code => COUNTRIES.includes(code)),
  timezone: z.string().max(60).transform((value, context) => {
    const zone = normalizeTimeZone(value)
    if (zone) return zone
    context.addIssue('invalid')
    return z.NEVER
  }),
})

export default defineEventHandler(async (event) => {
  const { userId } = await requireUser(event)
  const data = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await usePrisma().user.update({ where: { id: userId }, data })
    return { ok: true }
  })
})
