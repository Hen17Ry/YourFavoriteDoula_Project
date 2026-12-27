import { createError } from 'h3'
import { z } from 'zod'
import { orUnavailable, requireRole } from '../../utils/auth'
import { readQuery } from '../../utils/input'
import { useMedia } from '../../utils/media'
import { usePrisma } from '../../utils/prisma'
import { openModule, readModule } from '../../utils/program'
import { programOptions, slugSchema } from '../../utils/program-input'

const schema = z.strictObject({ slug: slugSchema })

/** Un module. Fermé, la réponse dit seulement pourquoi et quand : rien de son contenu ne part. */
export default defineEventHandler(async (event) => {
  const auth = await requireRole(event, 'MOTHER', 'DOULA', 'ADMIN')
  const { slug } = readQuery(event, schema)
  return orUnavailable(async () => {
    const opened = await openModule(usePrisma(), auth, slug, programOptions())
    if (!opened) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (opened.status === 'locked') return { locked: opened, module: null }
    return { locked: null, module: await readModule(usePrisma(), auth, opened, useMedia() !== null) }
  })
})
