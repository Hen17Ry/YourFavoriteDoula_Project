import { z } from 'zod'
import { refuseAgenda } from '../../../utils/agenda-refusals'
import { bookAppointment } from '../../../utils/appointments'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ at: z.iso.datetime() })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { at } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const result = await bookAppointment(usePrisma(), useRedis(), userId, new Date(at))
    if (result.status !== 'done') throw refuseAgenda(result.status)
    wakeWorker(event)
    logSecurity('appointment_booked', { userId })
    return { ok: true }
  })
})
