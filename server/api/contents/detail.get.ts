import { createError } from 'h3'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readContent } from '../../utils/contents/drafts'
import { idSchema, readQuery } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

/** Un contenu pour son éditeur. L'administrateur les lit tous ; une doula, son profil seulement. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(async () => {
    const content = await readContent(usePrisma(), actor, id)
    if (!content) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return content
  })
})
