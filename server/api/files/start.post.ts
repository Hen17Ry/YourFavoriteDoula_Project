import { createError } from 'h3'
import { z } from 'zod'
import { FILE_KINDS, FILE_RULES } from '../../../shared/utils/content-fields'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { startUpload } from '../../utils/files/uploads'
import { readInput } from '../../utils/input'
import { cleanText } from '../../utils/module-text'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ contentId: z.uuid(), kind: z.enum(FILE_KINDS), size: z.int().min(1), label: z.string().max(200).transform(name => cleanText(name).replace(/[/\\\n]/g, ' ').trim().slice(0, 100) || 'fichier') })

/** Annonce un fichier. Son nom sert seulement à le reconnaître dans l'éditeur : sur le disque, il est tiré au hasard. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const input = await readInput(event, schema)
  if (input.size > FILE_RULES[input.kind].max) throw createError({ statusCode: 413, statusMessage: 'Payload Too Large', data: { code: 'size' } })
  return orUnavailable(async () => {
    await enforceLimit(event, 'filesByUser', actor.userId)
    const result = await startUpload(usePrisma(), actor, input)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'started') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return result
  })
})
