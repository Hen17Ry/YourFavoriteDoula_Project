import { randomInt } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { canEnter, enforceLimit, ensureLoginBrowser, getIpMark, orUnavailable } from '../../utils/auth'
import { getEnv } from '../../utils/env'
import { emailSchema, readInput, returnSchema } from '../../utils/input'
import { buildLoginMail } from '../../utils/mail-templates'
import type { NewLogin } from '../../utils/login-requests'
import { attachLoginUser, cancelLogin, startLogin } from '../../utils/login-requests'
import { sendNow } from '../../utils/notify'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ email: emailSchema, returnTo: returnSchema })

/**
 * Après la réponse : ni son contenu, ni sa durée ne disent si le compte existe. L'attente change à chaque
 * fois : sans elle, une seconde requête, envoyée pendant le départ de l'e-mail, était un peu plus lente.
 */
async function deliver(event: H3Event, email: string, login: NewLogin, returnTo?: string): Promise<void> {
  const ip = getIpMark(event)
  let userId: string | undefined
  try {
    await sleep(randomInt(100, 1000))
    const user = await usePrisma().user.findUnique({ where: { email }, select: { id: true, firstName: true, staffStatus: true } })
    if (!user || !canEnter(user)) return logSecurity('login_requested', { ip, reason: user ? 'inactive' : 'unknown' })
    userId = user.id
    if (!await attachLoginUser(useRedis(), login.id, user.id, returnTo)) return
    // Après « # » : le navigateur n'envoie jamais cette partie à un serveur.
    const link = `${getEnv().APP_URL}/connexion/lien#${login.token}`
    await sendNow('login', user.id, buildLoginMail({ to: email, firstName: user.firstName, link, code: login.code }))
    logSecurity('login_requested', { userId, ip })
  }
  catch (error) {
    const code = (error as { code?: unknown } | null)?.code
    logSecurity('login_email_failed', { userId, ip, reason: typeof code === 'string' && /^\w+$/.test(code) ? code : 'error' })
    await cancelLogin(useRedis(), login.id).catch(() => {})
  }
}

export default defineEventHandler(async (event) => {
  const { email, returnTo } = await readInput(event, schema)
  await orUnavailable(async () => {
    await enforceLimit(event, 'startByIp')
    const login = await startLogin(useRedis(), email, ensureLoginBrowser(event))
    if (login) event.waitUntil(deliver(event, email, login, returnTo))
  })
  return { ok: true }
})
