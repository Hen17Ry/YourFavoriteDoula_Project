import type { H3Error, H3Event } from 'h3'
import { makeErrorSafe } from './utils/safe-error'

/**
 * Passe avant le gestionnaire de Nuxt, qui affiche ensuite app/error.vue ou du JSON.
 * En développement, les détails restent visibles.
 */
export default function errorHandler(error: H3Error, event: H3Event) {
  if (import.meta.dev) return
  const line = makeErrorSafe(error, { method: event.method, path: event.path })
  if (line) console.error(line)
}
