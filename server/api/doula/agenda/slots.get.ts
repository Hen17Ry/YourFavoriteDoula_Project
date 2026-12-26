import { createError } from 'h3'
import { getAppointmentMoveSlots } from '../../../utils/appointments'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'

/** Où déplacer un rendez-vous. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaSlotsByUser', userId)
    const slots = await getAppointmentMoveSlots(usePrisma(), useRedis(), { doulaId: userId }, id)
    if (!slots) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { slots: slots.map(slot => new Date(slot).toISOString()) }
  })
})
