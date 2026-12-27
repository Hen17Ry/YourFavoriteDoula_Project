import { createError } from 'h3'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readPreview } from '../../utils/contents/preview'
import { idSchema, readQuery } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

/** Le texte tel que le site le montrerait. Un relecteur ne voit que la version envoyée, dans son domaine. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA', 'REVIEWER')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(async () => {
    const preview = await readPreview(usePrisma(), actor, id)
    if (!preview) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return preview
  })
})
