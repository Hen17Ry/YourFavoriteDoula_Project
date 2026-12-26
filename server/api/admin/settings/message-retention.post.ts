import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { switchRetention } from '../../../utils/settings'

/** `messages` : le nombre affiché au moment de confirmer. S'il a changé, rien n'est activé. */
const schema = z.union([z.strictObject({ on: z.literal(true), messages: z.number().int().min(0) }), z.strictObject({ on: z.literal(false) })])

/** Active ou arrête l'effacement automatique des messages d'un accompagnement terminé. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const code = await switchRetention(usePrisma(), userId, input.on ? input.messages : null, new Date(), 'messages')
    if (code !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code } })
    return { ok: true }
  })
})
