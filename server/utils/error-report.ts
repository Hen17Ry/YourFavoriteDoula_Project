import type { ErrorEvent, Event, StackFrame } from '@sentry/node'
import * as Sentry from '@sentry/node'
import { getEnv } from './env'
import { getLogPath } from './safe-error'

/**
 * Envoie les erreurs à GlitchTip, installé chez nous : docs/suivi.md. Il ne reçoit que ce qui sert à réparer : le nom de l'erreur, son code,
 * l'endroit dans notre code, la version. Jamais le message, qui peut contenir un e-mail ou une note.
 * Deux barrières : reportError() fabrique un événement neuf, et cleanEvent() reconstruit tout ce qui sort, d'où que cela vienne.
 */
const WORD = /^\w{1,60}$/
const word = (value: unknown) => typeof value === 'string' && WORD.test(value) ? value : undefined
/** Un chemin de code. « @ » n'y sert qu'à un nom de paquet : « /@prisma », « pg@8 ». Jamais une adresse e-mail. */
const isPath = (file: string) => /^\/[\w/.@+-]{1,300}$/.test(file) && !/[^/]@(?!\d)/.test(file)
const isOurs = (file: string) => /(?:^|\/)(?:server|worker|scripts|node_modules|outils|chunks)\//.test(file)

/** « at nom (/app/server/chunks/nitro.mjs:12:3) » : le nom de la fonction, le fichier, la ligne. Rien d'autre d'une pile. */
export function readFrames(stack: unknown): StackFrame[] {
  return String(stack ?? '').split('\n').flatMap((line) => {
    const [, name, file, row] = /^\s+at (?:async )?(?:([\w$.<>[\] ]{1,80}) \()?(?:file:\/\/)?(\/[\w/.@+-]{1,300}):(\d{1,7}):\d{1,7}\)?$/.exec(line) ?? []
    return file && isPath(file) ? [{ function: name?.trim(), filename: file, lineno: Number(row), in_app: isOurs(file) && !file.includes('node_modules') }] : []
  }).slice(0, 20).reverse()
}

const cleanFrame = ({ function: name, filename, lineno, in_app }: StackFrame): StackFrame | null =>
  typeof filename === 'string' && isPath(filename) ? { function: typeof name === 'string' && /^[\w$.<>[\] ]{1,80}$/.test(name) ? name : undefined, filename, lineno: Number(lineno) || undefined, in_app: in_app === true } : null

/** Une adresse sans aucun identifiant : « /api/doula/clients/… ». */
export const cleanRoute = (path: string) => getLogPath(path).split('/').map(part => /\d/.test(part) || part.length > 30 ? '…' : part).join('/')
const TAGS: Record<string, RegExp> = { source: /^(?:site|worker)$/, status: /^\d{3}$/, method: /^[A-Z]{3,7}$/, route: /^\/[\w/.…-]{0,120}$/, code: WORD }

/** Ne garde que ce qui est écrit ici. Un champ que le kit ajouterait demain n'est donc pas envoyé. */
export function cleanEvent(event: Event): ErrorEvent | null {
  const error = event.exception?.values?.at(-1)
  if (!error) return null
  const tags = Object.fromEntries(Object.entries(TAGS).flatMap(([name, form]) => {
    const value = String(event.tags?.[name] ?? '')
    return form.test(value) ? [[name, value]] : []
  }))
  return {
    type: undefined, event_id: event.event_id, timestamp: event.timestamp, platform: 'node', level: 'error',
    release: word(event.release?.replace(/\W/g, '_')), environment: word(event.environment), tags,
    exception: { values: [{ type: word(error.type) ?? 'Error', value: tags.code ?? '', stacktrace: { frames: (error.stacktrace?.frames ?? []).flatMap(frame => cleanFrame(frame) ?? []) } }] },
  }
}

let isOn: boolean | undefined
export interface ReportOptions { dsn: string, release?: string, environment?: string, transport?: Sentry.NodeOptions['transport'] }
export function startReports({ dsn, release, environment, transport }: ReportOptions): void {
  Sentry.init({
    dsn, release, environment, transport,
    // Aucune collecte automatique : ni requêtes, ni console, ni variables, ni traces, ni sessions
    defaultIntegrations: false, integrations: [], tracesSampleRate: 0, maxBreadcrumbs: 0, sendClientReports: false, serverName: 'yfd',
    beforeBreadcrumb: () => null, beforeSendTransaction: () => null, beforeSend: event => cleanEvent(event),
  })
  isOn = true
}

function ready(): boolean {
  if (isOn === undefined) {
    const { GLITCHTIP_KEY, GLITCHTIP_HOST, SITE_STAGE } = getEnv()
    isOn = false
    const [key, project] = GLITCHTIP_KEY?.split('/') ?? []
    if (key && project) startReports({ dsn: `http://${key}@${GLITCHTIP_HOST}/${project}`, release: process.env.YFD_VERSION, environment: SITE_STAGE ?? 'public' })
  }
  return isOn
}

/** Jamais bloquant, jamais une erreur de plus : sans GlitchTip, le journal suffit. */
export function reportError(source: 'site' | 'worker', error: unknown, { status, method, path }: { status?: number, method?: string, path?: string } = {}): void {
  try {
    if (!ready()) return
    const { name, code, stack } = (error ?? {}) as { name?: unknown, code?: unknown, stack?: unknown }
    Sentry.captureEvent({
      level: 'error',
      tags: { source, code: word(code), status, method, route: path && cleanRoute(path) },
      exception: { values: [{ type: word(name) ?? 'Error', value: word(code) ?? '', stacktrace: { frames: readFrames(stack) } }] },
    })
  }
  catch {
    // Le suivi ne doit jamais casser ce qu'il suit
  }
}
export const flushReports = () => isOn ? Sentry.close(2000).then(() => {}, () => {}) : Promise.resolve()
