import { isIP } from 'node:net'

const clean = (ip: string) => ip.trim().replace(/^::ffff:(?=\d+\.)/i, '')

/**
 * Adresse IP de la visiteuse. X-Forwarded-For n'est lu que si la connexion vient d'un proxy déclaré :
 * on remonte la liste depuis la fin, et on s'arrête à la première adresse qui n'est pas un proxy.
 */
export function getClientIp(remoteAddress: string | undefined, forwardedFor: string | undefined, trustedProxies: string[]): string {
  let ip = clean(remoteAddress ?? '')
  const hops = (forwardedFor ?? '').split(',').map(clean)
  while (trustedProxies.includes(ip)) {
    const next = hops.pop()
    if (!next || !isIP(next)) break
    ip = next
  }
  return isIP(ip) ? ip : 'unknown'
}

/** Une box IPv6 dispose de milliards d'adresses : on compte par réseau /64. */
export function getIpGroup(ip: string): string {
  if (isIP(ip) !== 6) return ip
  const [head = '', tail] = ip.toLowerCase().split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const groups = tail === undefined ? start : [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end]
  return groups.slice(0, 4).map(group => Number.parseInt(group, 16).toString(16)).join(':')
}
