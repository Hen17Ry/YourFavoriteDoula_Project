import { createError, setResponseHeader } from 'h3'
import { z } from 'zod'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { cleanCaptions } from '../../utils/module-text'
import { requireModule, slugSchema } from '../../utils/program-input'

const schema = z.strictObject({ slug: slugSchema })

/** Sous-titres, servis par notre site quel que soit le service de vidéos : la CSP n'a rien à ouvrir pour eux. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER', 'DOULA', 'ADMIN')
  const { slug } = readQuery(event, schema)
  return orUnavailable(async () => {
    const { content } = await requireModule(event, auth, slug)
    const captions = cleanCaptions(content.captions)
    if (!captions) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    setResponseHeader(event, 'Content-Type', 'text/vtt; charset=utf-8')
    return captions
  })
})
