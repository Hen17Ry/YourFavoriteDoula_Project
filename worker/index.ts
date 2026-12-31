import 'dotenv/config'
import { purgeWords } from '../server/utils/call-notices'
import { purgeCalls } from '../server/utils/call-retention'
import { purgeErasures } from '../server/utils/erasures'
import { flushReports } from '../server/utils/error-report'
import { flushCounts } from '../server/utils/event-counts'
import { purgeUsage } from '../server/utils/usage'
import { getEnv } from '../server/utils/env'
import { purgeMailEvents } from '../server/utils/mail-events'
import { sendMail } from '../server/utils/mail'
import { checkMessageKeys, MessageKeyError } from '../server/utils/message-crypto'
import { remindOldReviews } from '../server/utils/contents/reminders'
import { submitCodeTexts } from '../server/utils/contents/start'
import { eraseAbandoned } from '../server/utils/files/uploads'
import { purgeMessages } from '../server/utils/message-retention'
import { extendPausedAccess } from '../server/utils/pause'
import { closePrisma, usePrisma } from '../server/utils/prisma'
import { sendPush, usePushSigner } from '../server/utils/push'
import { closeRedis, useRedis } from '../server/utils/redis'
import { logSecurity } from '../server/utils/security-log'
import { getActiveMessageRetention, getActiveRetention, readSettings } from '../server/utils/settings'
import { describeUncaught } from '../server/utils/uncaught'
import { runSales } from '../server/utils/installments'
import { catchUpEvents, handleEvent } from '../server/utils/payment-events'
import { hasPayments, usePayments } from '../server/utils/payments'
import { hasRooms, useRooms } from '../server/utils/rooms'
import { purgeRoomEvents, sweepRooms } from '../server/utils/rooms/rooms'
import { sweepRecordings } from '../server/utils/rooms/recordings'
import { startMailer } from './mailer'
import { readMetrics, startMetrics } from './metrics'

/** Processus séparé du site : pnpm worker. Envoie les e-mails et les rappels, suit les échéances des ventes, et efface les anciens appels. */
for (const name of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(name, (error) => {
    console.error(describeUncaught('worker', error))
    void flushReports().then(() => process.exit(1))
  })
}

const HOUR = 60 * 60_000
const say = (text: string) => console.info(`[envois] ${text}`)

function readEnv() {
  try {
    return getEnv()
  }
  catch (error) {
    console.error(error instanceof Error ? error.message : 'Configuration invalide')
    process.exit(1)
  }
}
const { REDIS_URL, APP_URL, METRICS_PORT, STATUS_DIR, MAIL_DAILY_LIMIT, MAIL_MONTHLY_LIMIT } = readEnv()
// Vérifie aussi que le paiement simulé ne tourne pas sur un vrai site
const payments = hasPayments() ? usePayments() : null

const db = usePrisma()
const mailer = await startMailer({ db, redisUrl: REDIS_URL, siteUrl: APP_URL, send: sendMail, push: (userId, permit) => sendPush(userId, permit, { db, redis: useRedis(), signer: usePushSigner() }), before: async () => {
  if (payments) await runSales(db, payments)
}, payment: async id => payments && handleEvent(db, payments, id) })

// Relue à chaque passage : une durée changée ou retirée dans les réglages compte dès le suivant
let known: number | null | undefined
async function purge(): Promise<void> {
  try {
    const settings = await readSettings(db)
    const retention = getActiveRetention(settings)
    if (retention !== known) say(retention ? `suppression automatique des appels de plus de ${retention} jours` : 'suppression automatique désactivée : pas encore activée dans les réglages')
    known = retention
    await purgeCalls(db, retention)
    await purgeMessages(db, getActiveMessageRetention(settings))
    await extendPausedAccess(db)
    await submitCodeTexts(db)
    await remindOldReviews(db)
    await eraseAbandoned(db)
    await purgeRoomEvents(db)
    await purgeWords(db)
    await purgeMailEvents(db)
    await purgeErasures(db)
    await purgeUsage(db)
  }
  catch (error) {
    console.error(describeUncaught('worker', error))
  }
}
const timer = setInterval(purge, 6 * HOUR)
void purge()

/** Chaque heure : le prestataire dit s'il a envoyé un événement qui n'est jamais arrivé. */
const compare = () => payments ? catchUpEvents(db, payments).catch(() => logSecurity('payment_check_failed', { reason: 'events' })) : undefined
const hourly = setInterval(compare, HOUR)
void compare()

/** Toutes les dix secondes : qui n'a plus le droit d'entrer dans une salle n'a plus le droit d'y rester. Un passage à la fois. */
const SWEEP = 10_000
let isSweeping = false, lastSweep = Date.now()
const sweep = async () => {
  if (isSweeping) return
  isSweeping = true
  if (hasRooms()) await sweepRooms(db, useRooms()).catch((error: unknown) => console.error(describeUncaught('worker', error)))
  // Même sans service vidéo : ce qui a expiré s'efface
  await sweepRecordings(db, hasRooms() ? useRooms() : null)
  isSweeping = false
  lastSweep = Date.now()
}
const rooms = setInterval(sweep, SWEEP)

const flushing = setInterval(() => flushCounts(useRedis()), 15_000)
// Une minute sans passage : bloqué, et Docker le redémarre ou le suivi le dit
const metrics = METRICS_PORT
  ? startMetrics(METRICS_PORT, { isAlive: () => Date.now() - lastSweep < 60_000, read: () => readMetrics({ db, redis: useRedis(), limits: { daily: MAIL_DAILY_LIMIT, monthly: MAIL_MONTHLY_LIMIT }, statusDir: STATUS_DIR }) })
  : null

await checkMessageKeys(db).catch((error: unknown) => error instanceof MessageKeyError && console.error(error.message))
say('prêt')

let stopping = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    if (stopping) return
    stopping = true
    clearInterval(timer)
    clearInterval(hourly)
    clearInterval(rooms)
    clearInterval(flushing)
    await metrics?.close()
    await mailer.close()
    await flushCounts(useRedis())
    await flushReports()
    await closePrisma()
    await closeRedis()
    say('arrêté')
    process.exit(0)
  })
}
