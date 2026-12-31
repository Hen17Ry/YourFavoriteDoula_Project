import { createServer } from 'node:http'
import type { Redis } from 'ioredis'
import type { PrismaClient } from '../prisma/generated/client'
import { CALL_QUEUE } from '../server/utils/call-queue'
import { readCounts } from '../server/utils/event-counts'
import { readMailUsage } from '../server/utils/mail-events'
import type { MailLimits } from '../server/utils/mail-events'
import { readService } from '../server/utils/people'
import { readBackup } from '../server/utils/service-state'

type Value = number | [labels: Record<string, string>, value: number][]
const MINUTE = 60_000

/** Le format de Prometheus : https://prometheus.io/docs/instrumenting/exposition_formats/ */
export function writeMetrics(metrics: Record<string, Value>): string {
  const clean = (value: string) => value.replace(/["\\\n]/g, '')
  return Object.entries(metrics).flatMap(([name, value]) => [
    `# TYPE ${name} ${name.endsWith('_total') ? 'counter' : 'gauge'}`,
    ...(typeof value === 'number' ? [`${name} ${value}`] : value.map(([labels, n]) => `${name}{${Object.entries(labels).map(([key, label]) => `${key}="${clean(label)}"`).join(',')}} ${n}`)),
  ]).join('\n') + '\n'
}

/** Des nombres et des dates, jamais une personne : aucun nom, aucun identifiant. */
export async function readMetrics({ db, redis, limits, statusDir }: { db: PrismaClient, redis: Redis, limits: MailLimits, statusDir?: string }, now = new Date()): Promise<Record<string, Value>> {
  const late = new Date(now.getTime() - 10 * MINUTE), day = new Date(now.getTime() - 24 * 60 * MINUTE)
  const [service, mail, events, attention, refusals, rooms, jobs, counts, backup] = await Promise.all([
    readService(db, now), readMailUsage(db, limits, now),
    db.providerEvent.count({ where: { doneAt: null, receivedAt: { lt: late } } }),
    db.order.count({ where: { attention: { not: null } } }),
    db.mailRefusal.count({ where: { at: { gt: day } } }),
    db.room.count({ where: { openedAt: { not: null }, endedAt: null } }),
    Promise.all((['wait', 'active', 'delayed', 'failed'] as const).map(async (state): Promise<[Record<string, string>, number]> => [{ state }, await (['wait', 'active'].includes(state) ? redis.llen(`bull:${CALL_QUEUE}:${state}`) : redis.zcard(`bull:${CALL_QUEUE}:${state}`))])),
    readCounts(redis), readBackup(statusDir),
  ])
  return {
    yfd_late_notices: service.lateMails,
    yfd_last_mail_timestamp_seconds: service.lastMail ? service.lastMail.getTime() / 1000 : 0,
    yfd_mails_today: mail.today, yfd_mails_month: mail.month, yfd_mail_limit_ratio: mail.share, yfd_mail_refusals_day: refusals,
    yfd_payment_events_late: events, yfd_orders_attention: attention,
    yfd_rooms_open: rooms,
    yfd_queue_jobs: jobs,
    yfd_events_total: Object.entries(counts).map(([event, n]) => [{ event }, n]),
    yfd_backup_ok: backup ? Number(backup.isGood) : 0,
    yfd_backup_last_good_timestamp_seconds: backup?.lastGood ? backup.lastGood.getTime() / 1000 : 0,
    yfd_backup_bytes: backup?.bytes ?? 0,
    yfd_backup_copy_ok: backup ? Number(backup.copy !== 'failed') : 0,
    process_resident_memory_bytes: process.memoryUsage.rss(),
  }
}

/** Écoute seulement sur le réseau intérieur de Docker : aucun port n'est publié. `isAlive` : le worker avance-t-il vraiment ? */
export function startMetrics(port: number, { read, isAlive }: { read: () => Promise<Record<string, Value>>, isAlive: () => boolean }) {
  let kept: { until: number, text: Promise<string> } | undefined
  const server = createServer(async (request, response) => {
    const send = (status: number, text: string) => response.writeHead(status, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' }).end(text)
    if (request.method !== 'GET') return send(405, '')
    if (request.url === '/sante') return send(isAlive() ? 200 : 503, isAlive() ? 'ok\n' : 'bloqué\n')
    if (request.url !== '/metrics') return send(404, '')
    if (!kept || kept.until < Date.now()) kept = { until: Date.now() + 10_000, text: read().then(writeMetrics) }
    await kept.text.then(text => send(200, text), () => {
      kept = undefined
      send(503, '')
    })
  })
  server.listen(port)
  return { close: () => new Promise<void>(resolve => server.close(() => resolve())) }
}
