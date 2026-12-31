import { readJourney, readMarketing } from '../../utils/account'
import { orUnavailable, RECENT_LOGIN, requireUser } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { usePushSigner } from '../../utils/push'
import { useRedis } from '../../utils/redis'
import { listSessions } from '../../utils/sessions'
import { readWeeklyChoice } from '../../utils/weekly'

/** « Mon compte ». La doula ne reçoit que ses informations et sa sécurité. */
export default defineEventHandler(async (event) => {
  const { userId, role, token, loginAt } = await requireUser(event)
  return orUnavailable(async () => {
    const db = usePrisma()
    const user = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { firstName: true, locale: true, country: true, timezone: true, email: true, twoFactor: { select: { _count: { select: { recoveryCodes: { where: { usedAt: null } } } } } } },
    })
    const { email, twoFactor, ...profile } = user
    const isMother = role === 'MOTHER'
    return {
      profile,
      email,
      /** Jusque-là, une action sensible ne redemande pas de code. */
      recentUntil: new Date(loginAt + RECENT_LOGIN).toISOString(),
      twoFactor: { enabled: Boolean(twoFactor), required: !isMother, recoveryCodes: twoFactor?._count.recoveryCodes ?? 0 },
      sessions: await listSessions(useRedis(), userId, token),
      mother: isMother ? { journey: await readJourney(db, userId), marketing: await readMarketing(db, userId), weekly: await readWeeklyChoice(db, userId) } : null,
      /** Notifications : pour une mère et une doula. Les derniers signes de chaque adresse suffisent à reconnaître cet appareil. */
      pushKey: isMother || role === 'DOULA' ? usePushSigner()?.publicKey ?? null : null,
      devices: (await db.pushSubscription.findMany({ where: { userId }, select: { endpoint: true } })).map(({ endpoint }) => endpoint.slice(-24)),
    }
  })
})
