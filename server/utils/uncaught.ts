import { reportError } from './error-report'
import { countEvent } from './event-counts'

/**
 * Une erreur qui échappe à tout le reste : une ligne avec son nom et son code, jamais son message, qui peut
 * contenir une donnée personnelle. Remplace l'affichage complet de Node et de Nitro.
 */
export function describeUncaught(source: 'site' | 'worker', error: unknown): string {
  countEvent('uncaught_error')
  reportError(source, error)
  const { name, code, stack } = (error ?? {}) as { name?: unknown, code?: unknown, stack?: unknown }
  const frames = String(stack ?? '').split('\n').filter(line => /^\s+at /.test(line)).slice(0, 8).map(line => line.trim())
  const word = (value: unknown) => typeof value === 'string' && /^\w+$/.test(value) ? value : undefined
  return JSON.stringify({ time: new Date().toISOString(), level: 'error', source, name: word(name), code: word(code), frames })
}
