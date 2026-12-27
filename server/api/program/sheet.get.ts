import { createError, sendRedirect } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { useMedia } from '../../utils/media'
import { requireModule, slugSchema } from '../../utils/program-input'

const schema = z.strictObject({ slug: slugSchema })

/** La fiche à imprimer : l'accès est vérifié, puis une adresse temporaire prend le relais. Marche sans JavaScript. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER', 'DOULA', 'ADMIN')
  const { slug } = readQuery(event, schema)
  const address = await orUnavailable(async () => {
    await enforceLimit(event, 'mediaByUser', auth.userId)
    const { content: { sheetAssetId } } = await requireModule(event, auth, slug)
    const access = sheetAssetId && await useMedia()?.getSources({ userId: auth.userId, module: slug, kind: 'sheet', assetId: sheetAssetId })
    if (!access) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return access.sources[0]!.src
  })
  return sendRedirect(event, address, 302)
})
