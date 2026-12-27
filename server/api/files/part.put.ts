import { createError, getRequestHeader, readRawBody } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { writePart } from '../../utils/files/uploads'
import { readQuery } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), offset: z.string().regex(/^\d{1,12}$/).transform(Number) })

/** Un morceau de fichier, 2 Mo au plus. Seule route qui accepte plus de 100 Ko : voir server/utils/body-limit.ts. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id, offset } = readQuery(event, schema)
  if (getRequestHeader(event, 'content-type') !== 'application/octet-stream') throw createError({ statusCode: 415, statusMessage: 'Unsupported Media Type' })
  return orUnavailable(async () => {
    await enforceLimit(event, 'partsByUser', actor.userId)
    const part = await readRawBody(event, false)
    const result = part && await writePart(usePrisma(), actor, id, offset, part)
    if (!result) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return result
  })
})
