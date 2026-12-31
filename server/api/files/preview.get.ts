import { createError } from 'h3'
import { z } from 'zod'
import { orUnavailable, requireRole } from '../../utils/auth'
import { IMAGE_WIDTHS } from '../../utils/files/check'
import { findPreview } from '../../utils/files/uploads'
import { readQuery } from '../../utils/input'
import { sendFile } from '../../utils/media/send'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), width: z.enum(IMAGE_WIDTHS.map(String) as [string]).optional() })

/** Un fichier avant sa publication : pour qui écrit ce contenu, et pour le relecteur de son domaine. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA', 'REVIEWER')
  const { id, width } = readQuery(event, schema)
  const file = await orUnavailable(() => findPreview(usePrisma(), actor, id, Number(width ?? 960)))
  if (!file) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  if ('address' in file) return sendRedirect(event, file.address, 302)
  return sendFile(event, file, 'fiche.pdf')
})
