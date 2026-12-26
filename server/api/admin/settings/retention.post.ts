import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { forgetSite, switchRetention } from '../../../utils/settings'

/** `calls` : le nombre affiché au moment de confirmer. S'il a changé, rien n'est activé. */
const schema = z.union([z.strictObject({ on: z.literal(true), calls: z.number().int().min(0) }), z.strictObject({ on: z.literal(false) })])

/** Active ou arrête la suppression automatique des anciens appels. Remplir le nom du juriste ne suffit pas. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const code = await switchRetention(usePrisma(), userId, input.on ? input.calls : null)
    if (code !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code } })
    forgetSite()
    return { ok: true }
  })
})
