import type { H3Event } from 'h3'
import { createError, deleteCookie, getCookie, getRequestHeader, isError, setCookie, setResponseHeader } from 'h3'
import { getClientIp, getIpGroup } from './client-ip'
import { keyedHash, randomToken } from './crypto'
import { getEnv } from './env'
import { usePrisma } from './prisma'
import { REQUEST_TTL } from './login-requests'
import { giveBack, hitLimit } from './rate-limit'
import type { LIMITS } from './rate-limit'
import { useRedis } from './redis'
import { getLogPath } from './safe-error'
import { logSecurity } from './security-log'
import { bookHeld } from './call-confirmed'
import { isSignup, openAccount, readSignup } from './signup'
import { keepWaiting } from './waiting-call'
import { closeSession, createSession, getSessionId, getDevice, readSession } from './sessions'
import { getNextPath } from '../../shared/utils/paths'
import type { Role, Stage } from '../../shared/utils/paths'

export interface Auth {
  userId: string
  firstName: string
  email: string
  role: Role
  stage: Stage
  loginAt: number
  expiresAt: number
  hasFactor: boolean
  /** Une mère a mis son parcours en pause : son espace devient très calme. */
  /** Toujours faux avant la fin de la connexion : une session à moitié ouverte n'apprend rien. */
  isPaused: boolean
  token: string
}

declare module 'h3' {
  interface H3EventContext {
    loginBrowser?: string
    auth?: Promise<Auth | null>
    /** Pour les pages, qui ne peuvent pas importer le code du serveur. */
    getAuth?: () => Promise<Auth | null>
  }
}

/** Le préfixe __Host- interdit au navigateur d'accepter ce cookie sans HTTPS ou venu d'un sous-domaine. */
const PREFIX = import.meta.dev ? '' : '__Host-'
export const SESSION_COOKIE = `${PREFIX}session`
export const LOGIN_COOKIE = `${PREFIX}login`
const TOKEN = /^[\w-]{43}$/
export const RECENT_LOGIN = 10 * 60_000

const cookieOptions = (maxAge: number) => ({ httpOnly: true, secure: !import.meta.dev, sameSite: 'lax', path: '/', maxAge }) as const

function readToken(event: H3Event, name: string): string | undefined {
  const value = getCookie(event, name)
  return value && TOKEN.test(value) ? value : undefined
}

/** Redis ou PostgreSQL en panne : 503. Jamais d'accès par défaut. */
export async function orUnavailable<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  }
  catch (error) {
    if (isError(error)) throw error
    throw createError({ statusCode: 503, statusMessage: 'Service Unavailable', cause: error })
  }
}

/** Une doula invitée ou désactivée n'entre pas. Partout, elle reçoit la même réponse qu'un compte qui n'existe pas. */
export const canEnter = ({ staffStatus }: { staffStatus: string | null }) => staffStatus === null || staffStatus === 'ACTIVE'

async function readAuth(event: H3Event): Promise<Auth | null> {
  const token = readToken(event, SESSION_COOKIE)
  if (!token) return null
  const session = await readSession(useRedis(), token)
  if (!session) return null

  // La base décide : compte supprimé ou désactivé, rôle changé ou double authentification retirée coupent l'accès aussitôt.
  const user = await usePrisma().user.findUnique({
    where: { id: session.userId },
    select: { role: true, staffStatus: true, firstName: true, email: true, twoFactor: { select: { userId: true } }, journey: { select: { pausedAt: true } } },
  })
  const missingFactor = user?.role !== 'MOTHER' && session.stage === 'full' && !user?.twoFactor
  if (!user || !canEnter(user) || user.role !== session.role || missingFactor) {
    await closeSession(useRedis(), token)
    return null
  }
  return { userId: session.userId, firstName: user.firstName, email: user.email, role: user.role, stage: session.stage, loginAt: session.loginAt, expiresAt: session.expiresAt, hasFactor: Boolean(user.twoFactor), isPaused: session.stage === 'full' && Boolean(user.journey?.pausedAt), token }
}

/** Session de la requête, lue une seule fois. */
export function getAuth(event: H3Event): Promise<Auth | null> {
  event.context.auth ??= orUnavailable(() => readAuth(event))
  return event.context.auth
}

function deny(event: H3Event, statusCode: 401 | 403, code: 'login' | 'role' | 'recent-login', userId?: string): never {
  logSecurity('access_denied', { userId, ip: getIpMark(event), reason: code, path: getLogPath(event.path) })
  throw createError({ statusCode, statusMessage: statusCode === 401 ? 'Unauthorized' : 'Forbidden', data: { code } })
}

/** Exige une session complète, double authentification comprise. */
export async function requireUser(event: H3Event): Promise<Auth> {
  const auth = await getAuth(event)
  if (auth?.stage !== 'full') deny(event, 401, 'login', auth?.userId)
  return auth
}

export async function requireRole(event: H3Event, ...roles: Role[]): Promise<Auth> {
  const auth = await requireUser(event)
  if (!roles.includes(auth.role)) deny(event, 403, 'role', auth.userId)
  return auth
}

/**
 * Pour une action sensible : connexion, ou identité confirmée, il y a moins de 10 minutes. Le second facteur
 * est compris : une session complète l'a déjà donné, et /api/account/verify le redemande.
 */
export async function requireRecentLogin(event: H3Event, ...roles: Role[]): Promise<Auth> {
  const auth = roles.length ? await requireRole(event, ...roles) : await requireUser(event)
  if (Date.now() - auth.loginAt > RECENT_LOGIN) deny(event, 403, 'recent-login', auth.userId)
  return auth
}

/** Exige une connexion arrêtée à l'étape de la double authentification. */
export async function requireStage(event: H3Event, stage: 'setup' | 'verify'): Promise<Auth> {
  const auth = await getAuth(event)
  if (auth?.stage !== stage) deny(event, 401, 'login', auth?.userId)
  return auth
}

/** Exige le droit d'activer une application : étape obligatoire de la doula, ou choix d'une mère déjà connectée. */
export async function requireSetup(event: H3Event): Promise<Auth> {
  const auth = await getAuth(event)
  if (auth?.stage === 'full' && auth.role === 'MOTHER' && !auth.hasFactor) return requireRecentLogin(event)
  return requireStage(event, 'setup')
}

/**
 * Exige la propriété d'une donnée. `find` reçoit l'identifiant de la session et doit le mettre dans la
 * requête : `where: { id, userId }`. La donnée d'une autre répond comme une donnée qui n'existe pas.
 */
export async function requireOwned<T>(event: H3Event, find: (userId: string) => Promise<T | null>): Promise<T> {
  const { userId } = await requireUser(event)
  const row = await orUnavailable(() => find(userId))
  if (row === null) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return row
}

/** L'écran de son appel découverte. */
export const OWN_CALL = '/espace/rendez-vous/appel'

/**
 * Après un lien ou un code. Une demande de compte gratuit ouvre d'abord le compte : l'adresse vient d'être confirmée.
 * `isSameBrowser` : la demande vient de ce navigateur. Un code n'est jamais accepté ailleurs.
 */
export async function openConfirmed(event: H3Event, value: string, method: 'link' | 'code', isSameBrowser: boolean, returnTo?: string): Promise<string | null> {
  if (!isSignup(value)) return openSession(event, value, method, returnTo)
  const account = await openAccount(usePrisma(), value)
  if (account?.isNew) logSecurity('account_created', { userId: account.userId, ip: getIpMark(event) })
  if (!account) return null
  const { call, timezone } = readSignup(value)
  if (!call || !account.isMother) return openSession(event, account.userId, method, returnTo)
  // Un autre navigateur, ou la double authentification à passer : rien n'est réservé. L'écran de son appel montre l'heure, la doula
  // et le numéro, écrits peut-être par quelqu'un d'autre, et elle confirme elle-même.
  if (!isSameBrowser || await usePrisma().twoFactor.count({ where: { userId: account.userId } })) {
    await keepWaiting(useRedis(), account.userId, { call, timezone })
    return openSession(event, account.userId, method, OWN_CALL)
  }
  // L'heure gardée devient un appel seulement maintenant. L'écran suivant dit ce qui s'est passé.
  const state = await bookHeld(event, { call, timezone }, account.userId)
  const next = await openSession(event, account.userId, method, OWN_CALL)
  return next === OWN_CALL ? `${next}?etat=${state}` : next
}

/** Ouvre une session et renvoie la page suivante. Null si le compte n'existe plus, ou n'a plus d'accès. */
export async function openSession(event: H3Event, userId: string, method: 'link' | 'code' | 'invitation', returnTo?: string): Promise<string | null> {
  const user = await usePrisma().user.findUnique({ where: { id: userId }, select: { role: true, staffStatus: true, twoFactor: { select: { userId: true } } } })
  if (!user || !canEnter(user)) return null
  // Obligatoire pour la doula et l'admin, facultative pour une mère.
  const stage = user.twoFactor ? 'verify' : user.role === 'MOTHER' ? 'full' : 'setup'
  await writeSession(event, { userId, role: user.role, stage })
  deleteCookie(event, LOGIN_COOKIE, cookieOptions(0))
  logSecurity('login_succeeded', { userId, ip: getIpMark(event), method, reason: stage })
  return getNextPath(stage, user.role, returnTo)
}

/** Nouvel identifiant à chaque changement de droits. L'ancien ne marche plus. */
export async function writeSession(event: H3Event, session: { userId: string, role: Role, stage: Stage, expiresAt?: number, loginAt?: number }): Promise<string> {
  const device = getDevice(getRequestHeader(event, 'user-agent'))
  const previous = readToken(event, SESSION_COOKIE)
  const { token, maxAge } = await createSession(useRedis(), { ...session, device }, previous)
  // Le même appareil, avec un nouvel identifiant : ses notifications le suivent
  if (previous) await usePrisma().pushSubscription.updateMany({ where: { userId: session.userId, sessionId: getSessionId(previous) }, data: { sessionId: getSessionId(token) } })
  setCookie(event, SESSION_COOKIE, token, cookieOptions(maxAge))
  return token
}

export function clearSessionCookie(event: H3Event): void {
  deleteCookie(event, SESSION_COOKIE, cookieOptions(0))
}

/** Navigateur qui a demandé le code. Gardé d'un envoi à l'autre, pour que l'ancien code marche encore. */
export function getLoginBrowser(event: H3Event): string | undefined {
  return readToken(event, LOGIN_COOKIE)
}

export function ensureLoginBrowser(event: H3Event): string {
  // Appelée deux fois dans la même demande, elle doit donner le même numéro
  const id = event.context.loginBrowser ??= getLoginBrowser(event) ?? randomToken()
  setCookie(event, LOGIN_COOKIE, id, cookieOptions(REQUEST_TTL / 1000))
  return id
}

function getIpHash(event: H3Event): string {
  const ip = getClientIp(event.node.req.socket?.remoteAddress, getRequestHeader(event, 'x-forwarded-for'), getEnv().TRUSTED_PROXIES)
  return keyedHash('ip', getIpGroup(ip))
}

/** Pour les journaux : relie deux événements, sans révéler l'adresse. */
export const getIpMark = (event: H3Event) => getIpHash(event).slice(0, 12)

/** Compte un essai, et répond 429 avec le temps d'attente s'il y en a trop. */
export function enforceLimit(event: H3Event, name: keyof typeof LIMITS, userId?: string): Promise<void> {
  return enforceSubjectLimit(event, name, userId ?? getIpHash(event), userId)
}

export const giveBackLimit = (event: H3Event, name: keyof typeof LIMITS): Promise<void> => giveBack(useRedis(), name, getIpHash(event))

/** La même chose pour ce qui n'est pas un compte : empreinte d'un e-mail, numéro d'un appel. */
export async function enforceSubjectLimit(event: H3Event, name: keyof typeof LIMITS, subject: string, userId?: string): Promise<void> {
  const wait = await hitLimit(useRedis(), name, subject)
  if (wait === 0) return
  const seconds = Math.ceil(wait / 1000)
  const blocked = name === 'twoFactorByUser' ? 'two_factor_blocked' : name === 'startByIp' || name === 'signupByIp' || name === 'checkByIp' ? 'login_blocked' : 'limit_reached'
  logSecurity(blocked, { userId, ip: getIpMark(event), reason: name })
  setResponseHeader(event, 'Retry-After', seconds)
  throw createError({ statusCode: 429, statusMessage: 'Too Many Requests', data: { code: 'too-many', retryAfter: seconds } })
}
