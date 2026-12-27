import { stat } from 'node:fs/promises'
import { createError, getRouterParam, setResponseHeaders } from 'h3'
import { isPublicImage } from '../../utils/contents/published'
import { imagePath } from '../../utils/files/uploads'
import { sendFile } from '../../utils/media/send'
import { usePrisma } from '../../utils/prisma'

/** Images des pages publiques. Une image d'un brouillon, d'un contenu retiré ou d'une doula sans accord : 404. */
export default defineEventHandler(async (event) => {
  const [, assetId, width] = getRouterParam(event, 'name')?.match(/^([0-9a-f]{32})-(480|960|1600)\.webp$/) ?? []
  const path = assetId && await isPublicImage(usePrisma(), assetId) ? imagePath(assetId, Number(width)) : null
  const size = path && (await stat(path).catch(() => null))?.size
  if (!path || !size) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  // Une heure, pas un an : un portrait retiré doit disparaître
  setResponseHeaders(event, { 'Cache-Control': 'public, max-age=3600' })
  return sendFile(event, { path, size, type: 'image/webp' }, '')
})
