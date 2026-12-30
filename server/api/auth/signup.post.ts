import { randomInt } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { firstNameSchema, zoneSchema } from '../../../shared/utils/calls'
import { canEnter, enforceLimit, ensureLoginBrowser, getIpMark, orUnavailable } from '../../utils/auth'
import { getEnv } from '../../utils/env'
import { emailSchema, readInput } from '../../utils/input'
import { attachLoginUser, cancelLogin, startLogin } from '../../utils/login-requests'
import type { NewLogin } from '../../utils/login-requests'
import { buildSignupMail } from '../../utils/mail-templates'
import { sendNow } from '../../utils/notify'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { packSignup, readSignupTerms } from '../../utils/signup'

const schema = z.strictObject({
  firstName: firstNameSchema,
  email: emailSchema,
  timezone: zoneSchema,
  terms: z.literal(true),
  /** Champ piège, invisible : seul un robot le remplit. */
  website: z.string().max(500),
})
type Request = z.output<typeof schema>

/**
 * Après la réponse, comme pour une connexion : ni son contenu, ni sa durée ne disent si l'adresse a déjà un compte. C'est l'e-mail
 * qui le dit, à elle seule. Un membre de l'équipe sans accès ne reçoit rien.
 */
async function deliver(event: H3Event, { email, firstName, timezone }: Request, login: NewLogin): Promise<void> {
  const ip = getIpMark(event)
  let userId: string | undefined
  try {
    await sleep(randomInt(100, 1000))
    const db = usePrisma()
    const user = await db.user.findUnique({ where: { email }, select: { id: true, firstName: true, staffStatus: true } })
    if (user && !canEnter(user)) return logSecurity('signup_requested', { ip, reason: 'inactive' })
    userId = user?.id
    if (!await attachLoginUser(useRedis(), login.id, user?.id ?? packSignup({ email, firstName, timezone, terms: await readSignupTerms(db) }))) return
    const link = `${getEnv().APP_URL}/connexion/lien#${login.token}`
    // Le prénom écrit par un inconnu ne part pas vers une adresse qui a déjà un compte : elle lit le sien
    await sendNow(user ? 'login' : 'signup', userId ?? null, buildSignupMail({ to: email, firstName: user?.firstName ?? firstName, link, code: login.code, known: Boolean(user) }))
    logSecurity('signup_requested', { userId, ip, reason: user ? 'known' : 'new' })
  }
  catch (error) {
    const code = (error as { code?: unknown } | null)?.code
    logSecurity('login_email_failed', { userId, ip, reason: typeof code === 'string' && /^\w+$/.test(code) ? code : 'error' })
    await cancelLogin(useRedis(), login.id).catch(() => {})
  }
}

/** Demande un compte gratuit de mère. Aucun rôle ne se choisit : un champ en plus est refusé. */
export default defineEventHandler(async (event) => {
  const request = await readInput(event, schema)
  await orUnavailable(async () => {
    await enforceLimit(event, 'signupByIp')
    const browser = ensureLoginBrowser(event)
    if (request.website) return logSecurity('call_trap', { ip: getIpMark(event) })
    const login = await startLogin(useRedis(), request.email, browser)
    if (login) event.waitUntil(deliver(event, request, login))
  })
  return { ok: true }
})
