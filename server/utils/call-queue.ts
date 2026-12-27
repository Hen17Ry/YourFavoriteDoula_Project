import type { H3Event } from 'h3'
import { Queue } from 'bullmq'
import { useRedis } from './redis'

export const CALL_QUEUE = 'call-mails'
let queue: Queue | undefined

/** Ne contient jamais de donnée personnelle : seulement « regarde la base » ou le numéro interne d'un message. */
export function useCallQueue(): Queue {
  if (!queue) {
    queue = new Queue(CALL_QUEUE, { connection: useRedis(), defaultJobOptions: { removeOnComplete: true, removeOnFail: true } })
    // La coupure est déjà notée par useRedis()
    queue.on('error', () => {})
  }
  return queue
}

/** Confie un événement de paiement au worker. Redis en panne : la relecture de la base le trouve dans la minute. */
export function queueEvent(event: H3Event, id: string): void {
  event.waitUntil(useCallQueue().add('payment', { id }, { jobId: `payment-${id}`, attempts: 5, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: true, removeOnFail: true }).catch(() => {}))
}

/** Demande au processus d'envoi de relire la base tout de suite. En cas d'échec, il la relit de toute façon chaque minute. */
export function wakeWorker(event: H3Event): void {
  event.waitUntil(useCallQueue().add('sweep', {}).catch(() => {}))
}
