import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { saveMailText } from '../../../utils/mail-texts'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ key: z.string().max(100).regex(/^[\w.]+$/), text: z.string().max(1200).nullable() })

/** Change un texte d'e-mail, ou revient à celui d'origine. Code récent demandé : ce texte part à toutes les mères. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { key, text } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await saveMailText(usePrisma(), userId, key, text)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: result === 'done', problem: result === 'done' ? null : result }
  })
})
