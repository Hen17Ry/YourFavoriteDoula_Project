import { createError } from 'h3'
import { setupSchema } from '../../../shared/utils/admin'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { finishSetup } from '../../utils/doulas'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

/** Dernière étape de l'invitation. Ensuite, chaque réglage se change à sa place : cette route ne sert qu'une fois. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const setup = await readInput(event, setupSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await finishSetup(usePrisma(), userId, setup)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    return { ok: true }
  })
})
