import { randomInt } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type { H3Event } from 'h3'
import { canEnter, ensureLoginBrowser, getIpMark } from './auth'
import { getEnv } from './env'
import { attachLoginUser, cancelLogin, retargetLogin, startLogin } from './login-requests'
import { buildBookingMail, buildSignupMail } from './mail-templates'
import { sendNow } from './notify'
import { usePrisma } from './prisma'
import { useRedis } from './redis'
import { logSecurity } from './security-log'
import { packSignup, readSignupTerms } from './signup'
import type { HeldCall } from './signup'

export interface Visitor { firstName: string, email: string, timezone: string }

/**
 * Envoie un code et un lien pour confirmer une adresse, puis ouvrir un compte gratuit. Avec `call`, la confirmation réserve aussi
 * l'heure gardée. Tout se passe après la réponse : ni son contenu, ni sa durée ne disent si l'adresse a déjà un compte. C'est
 * l'e-mail qui le dit, à elle seule. Un membre de l'équipe sans accès ne reçoit rien.
 */
export async function askConfirmation(event: H3Event, visitor: Visitor, call?: HeldCall): Promise<void> {
  const browser = ensureLoginBrowser(event)
  const login = await startLogin(useRedis(), visitor.email, browser)
  event.waitUntil(deliver(event, visitor, browser, login, call))
}

async function deliver(event: H3Event, { email, firstName, timezone }: Visitor, browser: string, login: Awaited<ReturnType<typeof startLogin>>, call?: HeldCall): Promise<void> {
  const ip = getIpMark(event)
  let userId: string | undefined
  try {
    // Pas de nouvel e-mail : un message récent marche encore. Il confirmera la dernière heure choisie dans ce navigateur, pas la première.
    if (!login && !call) return
    await sleep(randomInt(100, 1000))
    const db = usePrisma()
    const user = await db.user.findUnique({ where: { email }, select: { id: true, firstName: true, role: true, staffStatus: true } })
    if (user && !canEnter(user)) return logSecurity('signup_requested', { ip, reason: 'inactive' })
    userId = user?.id
    // Un membre de l'équipe ne réserve pas d'appel : son e-mail lui propose seulement d'entrer
    const isBooking = call !== undefined && (!user || user.role === 'MOTHER')
    const value = user && !isBooking ? user.id : packSignup({ email, firstName, timezone, terms: await readSignupTerms(db), ...isBooking ? { call } : {} })
    if (!login) return void await retargetLogin(useRedis(), email, browser, value)
    if (!await attachLoginUser(useRedis(), login.id, value)) return
    const link = `${getEnv().APP_URL}/connexion/lien#${login.token}`
    // Le prénom écrit par un inconnu ne part pas vers une adresse qui a déjà un compte : elle lit le sien
    const mail = { to: email, firstName: user?.firstName ?? firstName, link, code: login.code, known: Boolean(user) }
    await sendNow(user ? 'login' : 'signup', userId ?? null, isBooking ? buildBookingMail(mail) : buildSignupMail(mail))
    logSecurity('signup_requested', { userId, ip, reason: user ? 'known' : 'new' })
  }
  catch (error) {
    const code = (error as { code?: unknown } | null)?.code
    logSecurity('login_email_failed', { userId, ip, reason: typeof code === 'string' && /^\w+$/.test(code) ? code : 'error' })
    if (login) await cancelLogin(useRedis(), login.id).catch(() => {})
  }
}
