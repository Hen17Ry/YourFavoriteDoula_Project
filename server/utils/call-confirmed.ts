import type { H3Event } from 'h3'
import { announceBooked } from './call-booked'
import { bookCall } from './calls'
import { usePrisma } from './prisma'
import { useRedis } from './redis'
import { readSignup } from './signup'

/**
 * L'adresse vient d'être confirmée : l'heure gardée devient un appel. `nouveau` : réservé. `prevu` : elle avait déjà un appel, il ne
 * change pas. `prise` : l'heure n'était plus libre. Null : la demande ne contenait pas d'appel.
 */
export async function bookHeld(event: H3Event, value: string, userId: string): Promise<'nouveau' | 'prevu' | 'prise' | null> {
  const { call, email, timezone } = readSignup(value)
  if (!call) return null
  const db = usePrisma()
  const { firstName, role } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { firstName: true, role: true } })
  if (role !== 'MOTHER') return null
  const { holdId, doulaId, startsAt, phone } = call
  const result = await bookCall(db, useRedis(), doulaId, { userId, email, firstName, phone, channel: phone ? 'PHONE' : 'VIDEO', timezone, startsAt: new Date(startsAt) }, new Date(), holdId)
  if (result.status === 'booked') await announceBooked(event, doulaId, result.count)
  return result.status === 'booked' ? 'nouveau' : result.status === 'existing' ? 'prevu' : 'prise'
}
