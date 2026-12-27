import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { acceptNotebook } from '../../../utils/notebook'
import { usePrisma } from '../../../utils/prisma'

import { CONSENT_VERSIONS } from '../../../../shared/utils/consents'

const schema = z.strictObject({ version: z.literal(CONSENT_VERSIONS.NOTEBOOK) })

/** Son accord, pour le texte exact affiché. Sans lui, rien ne s'écrit dans le carnet. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await acceptNotebook(usePrisma(), userId)
    return { ok: true }
  })
})
