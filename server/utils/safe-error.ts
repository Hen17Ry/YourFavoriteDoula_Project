export interface ServerError extends Error {
  statusCode?: number
  statusMessage?: string
  unhandled?: boolean
  fatal?: boolean
  data?: unknown
  code?: unknown
}

/**
 * Adresse à écrire dans un journal : sans la partie après « ? », qui peut contenir un lien de connexion, sans
 * caractère qui agit sur le terminal, et sans ce qui ressemble à une adresse e-mail ou à un jeton.
 */
export function getLogPath(path: string): string {
  // Coupée d'abord : une adresse de 16 Ko ne doit pas coûter cher à relire
  return path.slice(0, 1000).split(/[?#]/)[0]!
    .replace(/[^\x21-\x7e]|%(?:[01][\da-f]|7f|c2%[89][\da-f])/gi, '')
    .split('/').map(part => /@|%40/.test(part) ? '…' : part.replace(/[\w-]{32,}/g, '…')).join('/')
    .slice(0, 100)
}

/**
 * Retire d'une erreur 500 tout détail technique avant la réponse, et renvoie la
 * ligne de journal. Le message d'origine n'est jamais journalisé : une erreur
 * Prisma peut contenir l'e-mail ou les notes d'une cliente.
 * Renvoie null pour une erreur 4xx prévue, laissée telle quelle. Une page introuvable est normale : une ligne
 * courte, niveau information.
 */
export function makeErrorSafe(error: ServerError, request: { method: string, path: string }): string | null {
  const statusCode = error.statusCode ?? 500
  const expected = !error.unhandled && !error.fatal
  const base = { time: new Date().toISOString(), level: statusCode === 404 ? 'info' : 'error', statusCode, method: request.method, path: getLogPath(request.path) }
  if (expected && statusCode < 500) return statusCode === 404 ? JSON.stringify(base) : null

  const cause = error.cause instanceof Error ? error.cause as ServerError : error
  const code = typeof cause.code === 'string' && /^\w+$/.test(cause.code) ? cause.code : undefined
  const frames = (cause.stack ?? '').split('\n').filter(line => /^\s+at /.test(line)).slice(0, 8).map(line => line.trim())
  const line = JSON.stringify(statusCode === 404 ? base : { ...base, name: cause.name, code, frames })

  error.message = statusCode === 404 ? 'Not Found' : 'Server Error'
  error.statusMessage = error.message
  error.data = undefined
  error.cause = undefined
  error.stack = undefined
  // Nitro n'écrit l'erreur complète dans les journaux que si l'un des deux est vrai.
  error.unhandled = false
  error.fatal = false
  return line
}
