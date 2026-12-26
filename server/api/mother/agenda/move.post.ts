import { z } from 'zod'
import { refuseAgenda } from '../../../utils/agenda-refusals'
import { moveAppointment } from '../../../utils/appointments'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ id: z.uuid(), at: z.iso.datetime() })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id, at } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const result = await moveAppointment(usePrisma(), useRedis(), { motherId: userId }, id, new Date(at))
    if (result !== 'done') throw refuseAgenda(result)
    wakeWorker(event)
    logSecurity('appointment_moved', { userId })
    return { ok: true }
  })
})
