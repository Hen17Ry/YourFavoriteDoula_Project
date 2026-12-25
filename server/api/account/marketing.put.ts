import { z } from 'zod'
import { CONSENT_VERSIONS } from '../../../shared/utils/consents'
import { saveMarketing } from '../../utils/account'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ accepts: z.boolean(), version: z.literal(CONSENT_VERSIONS.MARKETING) })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { accepts } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await saveMarketing(usePrisma(), userId, accepts)
    return { ok: true }
  })
})
