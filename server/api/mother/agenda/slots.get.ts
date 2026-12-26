import { createError } from 'h3'
import { z } from 'zod'
import { findBookingAccess, getAppointmentSlots, getAppointmentMoveSlots } from '../../../utils/appointments'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'

const schema = z.strictObject({ id: z.uuid().optional() })

/** Heures libres chez sa doula, et elle seule. `id` : le rendez-vous à déplacer. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id } = readQuery(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaSlotsByUser', userId)
    const db = usePrisma(), now = new Date()
    const access = id ? null : await findBookingAccess(db, userId, now)
    const slots = id ? await getAppointmentMoveSlots(db, useRedis(), { motherId: userId }, id, now) : access?.status === 'ACTIVE' ? await getAppointmentSlots(db, useRedis(), access, now) : []
    if (!slots) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { slots: slots.map(slot => new Date(slot).toISOString()) }
  })
})
