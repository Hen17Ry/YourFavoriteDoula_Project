import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { forgetLibrary } from '../../../utils/contents/published'
import { disableDoula } from '../../../utils/departure'
import { readInput } from '../../../utils/input'
import { buildDisabledMail } from '../../../utils/mail-templates'
import { sendLater } from '../../../utils/notify'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'

/** Pour chaque appel, groupe et cliente : une autre doula, ou personne. */
const choices = (max: number) => z.array(z.strictObject({ id: z.uuid(), to: z.uuid().nullable() })).max(max)
const schema = z.strictObject({
  id: z.uuid(),
  calls: choices(1000), cohorts: choices(200), clients: choices(1000),
})

/** Coupe l'accès d'une doula et confie ce qu'elle laisse. Tout passe, ou rien ne change. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, ...departure } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const db = usePrisma()
    const result = await disableDoula(db, useRedis(), userId, id, departure)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    // Son profil et sa photo quittent le site aussitôt
    forgetLibrary()
    wakeWorker(event)
    logSecurity('doula_disabled', { userId })
    const doula = await db.user.findUniqueOrThrow({ where: { id }, select: { email: true, firstName: true } })
    sendLater(event, 'access-ended', id, buildDisabledMail({ to: doula.email, firstName: doula.firstName }))
    return { ok: true }
  })
})
