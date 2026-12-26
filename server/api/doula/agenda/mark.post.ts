import { z } from 'zod'
import { refuseAgenda } from '../../../utils/agenda-refusals'
import { markAppointment } from '../../../utils/appointments'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), status: z.enum(['COMPLETED', 'NO_SHOW', 'CANCELLED', 'SCHEDULED']) })

/** Fait, absente ou annulé après l'heure. Avant l'heure : remettre en « prévu » un rendez-vous annulé. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, status } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await markAppointment(usePrisma(), userId, id, status)
    if (result !== 'done') throw refuseAgenda(result)
    wakeWorker(event)
    return { ok: true }
  })
})
