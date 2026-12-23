export interface ServerError extends Error {
  statusCode?: number
  statusMessage?: string
  unhandled?: boolean
  fatal?: boolean
  data?: unknown
  code?: unknown
}

/**
 * Retire d'une erreur 500 tout détail technique avant la réponse, et renvoie la
 * ligne de journal. Le message d'origine n'est jamais journalisé : une erreur
 * Prisma peut contenir l'e-mail ou les notes d'une cliente.
 * Renvoie null pour une erreur 4xx prévue, laissée telle quelle.
 */
export function makeErrorSafe(error: ServerError, request: { method: string, path: string }): string | null {
  const statusCode = error.statusCode ?? 500
  if (!error.unhandled && !error.fatal && statusCode < 500) return null

  const cause = error.cause instanceof Error ? error.cause as ServerError : error
  const code = typeof cause.code === 'string' && /^\w+$/.test(cause.code) ? cause.code : undefined
  const frames = (cause.stack ?? '').split('\n').filter(line => /^\s+at /.test(line)).slice(0, 8).map(line => line.trim())
  // Sans la partie après « ? » : elle peut contenir un lien de connexion.
  const path = request.path.split('?')[0]
  const line = JSON.stringify({ time: new Date().toISOString(), level: 'error', statusCode, method: request.method, path, name: cause.name, code, frames })

  error.message = 'Server Error'
  error.statusMessage = 'Server Error'
  error.data = undefined
  error.cause = undefined
  error.stack = undefined
  // Nitro n'écrit l'erreur complète dans les journaux que si l'un des deux est vrai.
  error.unhandled = false
  error.fatal = false
  return line
}
