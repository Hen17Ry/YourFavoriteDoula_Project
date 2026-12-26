import { createError } from 'h3'
import { z } from 'zod'
import { readZone } from '../../../utils/admin'
import { previewHandOver } from '../../../utils/appointments'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'

const schema = z.strictObject({ id: z.uuid(), doulaId: z.uuid() })

/** Avant de confier une cliente : ses rendez-vous à venir, et les heures libres chez la doula choisie. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id, doulaId } = readQuery(event, schema)
  return orUnavailable(async () => {
    const preview = await previewHandOver(usePrisma(), useRedis(), id, doulaId)
    if (!preview) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ...preview, timezone: await readZone(usePrisma(), userId) }
  })
})
