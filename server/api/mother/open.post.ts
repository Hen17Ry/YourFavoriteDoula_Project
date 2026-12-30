import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { openOwn } from '../../utils/situation'

const schema = z.strictObject({ what: z.enum(['call', 'proposal']) })

/** Son appel ou sa proposition, sans rechercher l'e-mail. Aucun identifiant reçu : le serveur trouve les siens. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { what } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const to = await openOwn(usePrisma(), userId, what)
    if (!to) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { to }
  })
})
