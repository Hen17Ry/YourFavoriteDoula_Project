/**
 * Adresse mal encodée, par exemple « /%E0%A4 » : renvoie la même sans les parties illisibles, ou null si tout se lit.
 * Vue Router écrirait sinon ces parties telles quelles dans le journal. Toujours une adresse de ce site.
 */
export function getReadableAddress(path: string): string | null {
  const isReadable = (value: string) => {
    try {
      decodeURIComponent(value)
      return true
    }
    catch {
      return false
    }
  }
  if (isReadable(path)) return null
  const readable = path.replace(/%(?![\da-f]{2})|(?:%[\da-f]{2})+/gi, part => isReadable(part) ? part : '')
  return `/${readable.replace(/^[/\\]+/, '')}`
}
