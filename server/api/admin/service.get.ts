import { orUnavailable, requireRole } from '../../utils/auth'
import { readZone } from '../../utils/admin'
import { getHealthReport } from '../../utils/health'
import { hasRooms, useRooms } from '../../utils/rooms'
import { readService } from '../../utils/people'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'

/** « État du service » : seulement ce qui est vraiment mesuré ici. Sauvegardes et surveillance arrivent avec la mise en ligne. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  return orUnavailable(async () => {
    const db = usePrisma()
    const { failed } = await getHealthReport({ base: () => db.$queryRaw`SELECT 1`, files: () => useRedis().ping(), ...hasRooms() ? { rooms: () => useRooms().check() } : {} })
    return { zone: await readZone(db, userId), failed, hasRooms: hasRooms(), ...await readService(db) }
  })
})
