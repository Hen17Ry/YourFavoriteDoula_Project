import type { H3Event } from 'h3'
import { getIpMark } from './auth'
import { MAX_NEW_CALLS } from './calls'
import { buildLimitMail } from './call-mails'
import { wakeWorker } from './call-queue'
import { getEnv } from './env'
import { sendLater } from './notify'
import { usePrisma } from './prisma'
import { useRedis } from './redis'
import { logSecurity } from './security-log'

/** Après une réservation : les e-mails partent, et la doula apprend, une fois par jour, que son plafond est atteint. */
export async function announceBooked(event: H3Event, doulaId: string, count: number): Promise<void> {
  wakeWorker(event)
  logSecurity('call_booked', { ip: getIpMark(event) })
  if (count < MAX_NEW_CALLS || !await useRedis().set(`call-cap:${doulaId}`, '1', 'EX', 86_400, 'NX')) return
  logSecurity('call_cap_reached', { count })
  const doula = await usePrisma().user.findUniqueOrThrow({ where: { id: doulaId }, select: { email: true, firstName: true } })
  sendLater(event, 'call-limit', doulaId, buildLimitMail({ to: doula.email, firstName: doula.firstName, siteUrl: getEnv().APP_URL, max: MAX_NEW_CALLS }))
}
