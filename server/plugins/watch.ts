import { flushReports } from '../utils/error-report'
import { flushCounts } from '../utils/event-counts'
import { usePrisma } from '../utils/prisma'
import { useRedis } from '../utils/redis'
import { countView, flushUsage } from '../utils/usage'

/** Compteurs du suivi technique et fréquentation : des nombres, écrits de temps en temps. */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('afterResponse', event => countView({
    method: event.method, path: event.path, status: getResponseStatus(event), mode: getRequestHeader(event, 'sec-fetch-mode'), agent: getRequestHeader(event, 'user-agent'),
  }))
  const flush = () => Promise.all([flushCounts(useRedis()), flushUsage(usePrisma())]).then(() => {}, () => {})
  const timer = setInterval(flush, 15_000)
  timer.unref()
  nitroApp.hooks.hook('close', async () => {
    clearInterval(timer)
    await flush()
    await flushReports()
  })
})
