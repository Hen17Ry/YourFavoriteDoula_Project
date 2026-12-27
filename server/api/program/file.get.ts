import { createError } from 'h3'
import { z } from 'zod'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { useLocalMedia } from '../../utils/media'
import { sendFile } from '../../utils/media/send'
import { requireModule } from '../../utils/program-input'

const schema = z.strictObject({ token: z.string().regex(/^[\w-]{1,400}\.[\w-]{43}$/) })

/**
 * Fichiers du fournisseur local. L'adresse ne suffit pas : il faut aussi la session de la personne à qui elle a été donnée, et un
 * accès encore valide. Copiée, expirée ou fausse, elle répond comme si elle n'existait pas.
 */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER', 'DOULA', 'ADMIN')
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
  // Un nom qui ne dit rien dans un dossier de téléchargements
  return sendFile(event, file, `fiche-${position}.pdf`)
})
