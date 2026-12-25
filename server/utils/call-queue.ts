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

/** Demande au processus d'envoi de relire la base tout de suite. En cas d'échec, il la relit de toute façon chaque minute. */
export function wakeWorker(event: H3Event): void {
  event.waitUntil(useCallQueue().add('sweep', {}).catch(() => {}))
}
