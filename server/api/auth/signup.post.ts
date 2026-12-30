import { z } from 'zod'
import { firstNameSchema, zoneSchema } from '../../../shared/utils/calls'
import { enforceLimit, ensureLoginBrowser, getIpMark, orUnavailable } from '../../utils/auth'
import { askConfirmation } from '../../utils/confirm-address'
import { emailSchema, readInput } from '../../utils/input'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({
  firstName: firstNameSchema,
  email: emailSchema,
  timezone: zoneSchema,
  terms: z.literal(true),
  /** Champ piège, invisible : seul un robot le remplit. */
  website: z.string().max(500),
})

/** Demande un compte gratuit de mère. Aucun rôle ne se choisit : un champ en plus est refusé. */
export default defineEventHandler(async (event) => {
  const { website, terms: _, ...visitor } = await readInput(event, schema)
  await orUnavailable(async () => {
    await enforceLimit(event, 'signupByIp')
    if (website) {
      ensureLoginBrowser(event)
      return logSecurity('call_trap', { ip: getIpMark(event) })
    }
    await askConfirmation(event, visitor)
  })
  return { ok: true }
})
