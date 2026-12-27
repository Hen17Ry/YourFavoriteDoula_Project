import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { useMedia } from '../../utils/media'
import { requireModule, slugSchema } from '../../utils/program-input'

const schema = z.strictObject({ slug: slugSchema, kind: z.enum(['video', 'audio']) })

/** Adresses temporaires d'une vidéo ou d'un audio, pour cette personne et ce module. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER', 'DOULA', 'ADMIN')
  const { slug, kind } = readQuery(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'mediaByUser', auth.userId)
    const { content } = await requireModule(event, auth, slug)
    const assetId = kind === 'video' ? content.videoAssetId : content.audioAssetId
    const access = assetId && await useMedia()?.getSources({ userId: auth.userId, module: slug, kind, assetId })
    if (!access) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return access
  })
})
