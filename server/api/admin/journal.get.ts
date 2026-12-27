import { z } from 'zod'
import type { Body } from '../../../shared/utils/content-fields'
import { readZone } from '../../utils/admin'
import { orUnavailable, requireRole } from '../../utils/auth'
import { getContentName, getTitle } from '../../utils/contents/names'
import { readQuery } from '../../utils/input'
import { listEvents } from '../../utils/journal'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ before: z.uuid().optional() })

/** Lecture seulement. Aucune route ne modifie ni n'efface le journal, et la base le refuse. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { before } = readQuery(event, schema)
  return orUnavailable(async () => {
    const db = usePrisma(), { events, next } = await listEvents(db, before)
    // Le nom d'aujourd'hui, relu maintenant : le journal ne garde qu'un nom interne
    const rows = await db.content.findMany({ where: { key: { in: events.flatMap(({ details }) => details.content ?? []) } }, select: { kind: true, key: true, draft: true, owner: { select: { firstName: true } } } })
    const names = new Map(rows.map(row => [row.key, getContentName(row, getTitle(row.draft as Body), row.owner?.firstName)]))
    return { timezone: await readZone(db, userId), events: events.map(event => ({ ...event, content: event.details.content ? names.get(event.details.content) ?? null : null })), next }
  })
})
