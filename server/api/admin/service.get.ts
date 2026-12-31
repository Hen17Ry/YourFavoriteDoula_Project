import { orUnavailable, requireRole } from '../../utils/auth'
import { readZone } from '../../utils/admin'
import { getEnv } from '../../utils/env'
import { getHealthReport } from '../../utils/health'
import { hasRooms, useRooms } from '../../utils/rooms'
import { readService } from '../../utils/people'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { readAlerts, readBackup } from '../../utils/service-state'
import { readUsage } from '../../utils/usage'

/** « État du service » : seulement ce qui est vraiment mesuré ici. Sauvegardes et alertes : sur le serveur seulement. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  return orUnavailable(async () => {
    const db = usePrisma(), { STATUS_DIR, ALERTS_URL } = getEnv()
    const { failed } = await getHealthReport({ base: () => db.$queryRaw`SELECT 1`, files: () => useRedis().ping(), ...hasRooms() ? { rooms: () => useRooms().check() } : {} })
    return { zone: await readZone(db, userId), failed, hasRooms: hasRooms(), ...await readService(db), backup: await readBackup(STATUS_DIR), alerts: await readAlerts(ALERTS_URL), isWatched: Boolean(ALERTS_URL), usage: await readUsage(db) }
  })
})
