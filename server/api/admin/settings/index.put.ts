import { z } from 'zod'
import { nameSchema, RETENTION } from '../../../../shared/utils/admin'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { emailSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'
import { forgetSite, saveCompanySettings } from '../../../utils/settings'

const schema = z.union([
  z.strictObject({ minNoticeHours: z.number().int().min(1).max(336), openDays: z.number().int().min(1).max(90) }),
  z.strictObject({ contactEmail: emailSchema.nullable() }),
  z.strictObject({
    callRetentionDays: z.number().int().min(RETENTION[0]).max(RETENTION[1]),
    retentionReviewedBy: nameSchema.nullable(),
    retentionReviewedOn: z.iso.date().refine(day => Date.parse(day) <= Date.now()).nullable(),
  }).refine(({ retentionReviewedBy, retentionReviewedOn }) => (retentionReviewedBy === null) === (retentionReviewedOn === null)),
])

/** Un groupe de réglages à la fois. Enregistrer une durée n'efface rien : l'activation est à part, dans retention.post.ts. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const patch = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await saveCompanySettings(usePrisma(), userId, patch)
    forgetSite()
    logSecurity('settings_changed', { userId })
    return { ok: true }
  })
})
