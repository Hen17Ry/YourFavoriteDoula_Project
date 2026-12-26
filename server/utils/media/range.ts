/** Un morceau à la fois : la lecture redemande la suite, et l'accès est vérifié de nouveau. */
export const CHUNK = 256 * 1024

/** Null : le fichier entier. « invalid » : morceau impossible. */
export function getByteRange(header: string | undefined, size: number): { start: number, end: number } | 'invalid' | null {
  const match = header?.match(/^bytes=(\d{0,15})-(\d{0,15})$/)
  if (!match || (!match[1] && !match[2])) return null
  const [, from, to] = match
  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = Math.min(from && to ? Number(to) : size - 1, size - 1, start + CHUNK - 1)
  return start < size && start <= end ? { start, end } : 'invalid'
}
