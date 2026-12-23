import { getHealthReport } from '../utils/health'
import { usePrisma } from '../utils/prisma'
import { useRedis } from '../utils/redis'

export default defineEventHandler(async (event) => {
  const report = await getHealthReport({
    postgresql: () => usePrisma().$queryRaw`SELECT 1`,
    redis: () => useRedis().ping(),
  })

  if (report.failed.length > 0) {
    console.error(`[health] service indisponible : ${report.failed.join(', ')}`)
  }

  setResponseStatus(event, report.statusCode)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return report.body
})
