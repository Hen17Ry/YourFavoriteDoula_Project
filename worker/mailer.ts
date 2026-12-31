import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import type { PrismaClient } from '../prisma/generated/client'
import { deliverAccountNotice, findDueAccountNotices } from '../server/utils/account-notices'
import { deliverAgendaNotice, findDueAgendaNotices, planReminders } from '../server/utils/agenda-notices'
import { deliverNotice, findDueNotices } from '../server/utils/call-notices'
import { CALL_QUEUE } from '../server/utils/call-queue'
import { deliverSaleNotice, findDueSaleNotices } from '../server/utils/sale-notices'
import { deliverWeekly, findDueWeekly } from '../server/utils/weekly'
import type { WeeklySenders } from '../server/utils/weekly'
import { deliverReminder, findDueReminders } from '../server/utils/visit-reminders'
import type { SealedMail } from '../server/utils/mail'
import { refreshMailTexts } from '../server/utils/mail-texts'

export interface MailerOptions { db: PrismaClient, redisUrl: string, siteUrl: string, send: (mail: SealedMail) => Promise<void>, push?: WeeklySenders['push'], everyMs?: number, before?: () => Promise<void>, payment?: (id: string) => Promise<unknown> }

/** La moitié de ce que le service d'envoi accepte : l'autre reste aux codes de connexion, envoyés par le site. */
const LIMITER = { max: 5, duration: 1000 }

/**
 * Envoie les messages des appels, des séances, des rendez-vous, des ventes et de la semaine. PostgreSQL dit quoi envoyer et quand ; Redis ne fait que réveiller au bon
 * moment. Si Redis est vidé ou si ce processus s'arrête, la relecture de la base recrée tout.
 */
export async function startMailer({ db, redisUrl, siteUrl, send, push = async () => false, everyMs = 60_000, before, payment }: MailerOptions) {
  let reported = false
  const connect = () => {
    const redis = new Redis(redisUrl, { maxRetriesPerRequest: null, retryStrategy: attempt => Math.min(attempt * 200, 5000) })
    redis.on('error', () => {
      if (!reported) console.error('[envois] Redis ne répond pas, nouvelles tentatives en cours')
      reported = true
    })
    redis.on('ready', () => {
      reported = false
    })
    return redis
  }
  const connections = [connect(), connect()] as const
  const queue = new Queue(CALL_QUEUE, { connection: connections[0] })

  /** Un même message n'est jamais deux fois dans la file : son numéro sert d'identifiant. */
  async function sweep(): Promise<number> {
    // Les échéances d'abord : leurs messages partent dans la foulée. Une panne ici ne retient aucun e-mail.
    await before?.().catch(() => {})
    const now = new Date()
    const notices = await findDueNotices(db, now)
    for (const { id, sendAt } of notices) {
      await queue.add('send', { id }, {
        jobId: `notice-${id}`, delay: Math.max(0, sendAt.getTime() - now.getTime()),
        attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true,
      })
    }
    const letters = await findDueAccountNotices(db, now)
    for (const { id } of letters) {
      await queue.add('letter', { id }, { jobId: `letter-${id}`, attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true })
    }
    const sales = await findDueSaleNotices(db, now)
    for (const { id } of sales) {
      await queue.add('sale', { id }, { jobId: `sale-${id}`, attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true })
    }
    await planReminders(db, now)
    const agenda = await findDueAgendaNotices(db, now)
    for (const { id } of agenda) {
      await queue.add('agenda', { id }, { jobId: `agenda-${id}`, attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true })
    }
    // L'identifiant est celui de la mère : la semaine est réservée dans la base au moment d'envoyer
    const weekly = await findDueWeekly(db, now)
    for (const id of weekly) {
      await queue.add('weekly', { id }, { jobId: `weekly-${id}`, attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true })
    }
    const reminders = await findDueReminders(db, now)
    for (const { id } of reminders) {
      await queue.add('reminder', { id }, { jobId: `reminder-${id}`, attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true })
    }
    return reminders.length + weekly.length + notices.length + letters.length + sales.length + agenda.length
  }

  const worker = new Worker<{ id: string }>(CALL_QUEUE, async (job) => {
    try {
      await refreshMailTexts(db).catch(() => {})
      if (job.name === 'send') await deliverNotice(db, job.data.id, send, siteUrl, new Date(), push)
      else if (job.name === 'letter') await deliverAccountNotice(db, job.data.id, send, siteUrl)
      else if (job.name === 'sale') await deliverSaleNotice(db, job.data.id, send, siteUrl)
      else if (job.name === 'agenda') await deliverAgendaNotice(db, job.data.id, send, siteUrl, new Date(), push)
      else if (job.name === 'weekly') await deliverWeekly(db, job.data.id, { mail: send, push }, siteUrl)
      else if (job.name === 'reminder') await deliverReminder(db, job.data.id, { mail: send, push }, siteUrl)
      else if (job.name === 'payment') {
        await payment?.(job.data.id)
        // Le reçu part dans la foulée
        await sweep()
      }
      else await sweep()
    }
    catch {
      // Redis garde le message d'une erreur, et celui de Prisma peut contenir une adresse
      throw new Error('Nouvel essai plus tard')
    }
  }, { connection: connections[1], concurrency: 4, limiter: LIMITER })
  // Déjà notées par deliverNotice() ou par les événements de Redis
  worker.on('error', () => {})
  queue.on('error', () => {})

  // Redis ou la base ne répond pas : la prochaine relecture rattrape tout
  const safeSweep = () => sweep().catch(() => 0)
  await worker.waitUntilReady()
  await safeSweep()
  const timer = setInterval(safeSweep, everyMs)
  return {
    sweep,
    async close() {
      clearInterval(timer)
      // Attend la fin des envois commencés
      await worker.close()
      await queue.close()
      for (const redis of connections) redis.disconnect()
    },
  }
}
