import { refuseAgenda } from '../../../utils/agenda-refusals'
import { cancelAppointment } from '../../../utils/appointments'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const result = await cancelAppointment(usePrisma(), { doulaId: userId }, id)
    if (result !== 'done') throw refuseAgenda(result)
    wakeWorker(event)
    logSecurity('appointment_cancelled', { userId })
    return { ok: true }
  })
})
