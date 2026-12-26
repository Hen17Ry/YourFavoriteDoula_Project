import { createReadStream } from 'node:fs'
import { createError, getRequestHeader, sendStream, setResponseHeaders, setResponseStatus } from 'h3'
import { z } from 'zod'
import { orUnavailable, requireUser } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { useLocalMedia } from '../../utils/media'
import { getByteRange } from '../../utils/media/range'
import { requireModule } from '../../utils/program-input'

const schema = z.strictObject({ token: z.string().regex(/^[\w-]{1,400}\.[\w-]{43}$/) })

/**
 * Fichiers du fournisseur local. L'adresse ne suffit pas : il faut aussi la session de la personne à qui elle a été donnée, et un
 * accès encore valide. Copiée, expirée ou fausse, elle répond comme si elle n'existait pas.
 */
export default defineEventHandler(async (event) => {
  const auth = await requireUser(event)
  const { token } = readQuery(event, schema)
  const { file, position } = await orUnavailable(async () => {
    const file = await useLocalMedia()?.open(token, auth.userId)
    if (!file) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    const { content, position } = await requireModule(event, auth, file.module)
    // Remplacé depuis : l'ancien fichier ne se lit plus
    const current = { video: content.videoAssetId, audio: content.audioAssetId, sheet: content.sheetAssetId }[file.kind]
    if (current !== file.assetId) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { file, position }
  })
  setResponseHeaders(event, {
    'Content-Type': file.type, 'Accept-Ranges': 'bytes',
    // Un nom qui ne dit rien dans un dossier de téléchargements
    ...file.kind === 'sheet' ? { 'Content-Disposition': `attachment; filename="fiche-${position}.pdf"` } : {},
  })
  const range = getByteRange(getRequestHeader(event, 'range'), file.size)
  if (range === 'invalid') {
    setResponseHeaders(event, { 'Content-Range': `bytes */${file.size}` })
    throw createError({ statusCode: 416, statusMessage: 'Range Not Satisfiable' })
  }
  const { start, end } = range ?? { start: 0, end: file.size - 1 }
  if (range) {
    setResponseStatus(event, 206)
    setResponseHeaders(event, { 'Content-Range': `bytes ${start}-${end}/${file.size}` })
  }
  setResponseHeaders(event, { 'Content-Length': end - start + 1 })
  return sendStream(event, createReadStream(file.path, { start, end }))
})
