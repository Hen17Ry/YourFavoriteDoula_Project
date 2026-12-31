import type { H3Error, H3Event } from 'h3'
import { reportError } from './utils/error-report'
import { countEvent } from './utils/event-counts'
import { makeErrorSafe } from './utils/safe-error'

/**
 * Passe avant le gestionnaire de Nuxt, qui affiche ensuite app/error.vue ou du JSON.
 * En développement, les détails restent visibles.
 */
export default function errorHandler(error: H3Error, event: H3Event) {
  if (import.meta.dev) return
  // Avant que l'erreur soit vidée de ses détails. Une erreur prévue ne compte pas.
  const status = error.statusCode ?? 500
  if (status >= 500) {
    countEvent('server_error')
    if (status !== 503) reportError('site', error.cause instanceof Error ? error.cause : error, { status, method: event.method, path: event.path })
  }
  const line = makeErrorSafe(error, { method: event.method, path: event.path })
  if (!line) return
  if (error.statusCode === 404) console.info(line)
  else console.error(line)
}
