import { PUBLIC_PAGES } from '../../shared/utils/public-pages'

declare global {
  /** Écrit pendant le build par nuxt.config.ts : `true` si « pnpm check:publication » réussit. */
  const __PUBLISHABLE__: boolean
}

/** « noindex » partout, sauf sur les pages publiques d'un site dont tous les contenus sont relus. */
export function getRobotsTag(path: string, publishable: boolean): string | undefined {
  return publishable && PUBLIC_PAGES.includes(path.split('?')[0]!) ? undefined : 'noindex, nofollow'
}

/**
 * Aucune adresse privée n'est écrite ici : ce fichier est public. Les pages privées restent lisibles par les
 * robots pour qu'ils voient leur « noindex », que « Disallow » leur cacherait.
 */
export function buildRobots(siteUrl: string, publishable: boolean): string {
  const lines = ['User-agent: *', 'Disallow: /api/']
  if (publishable) lines.push('', `Sitemap: ${siteUrl}/sitemap.xml`)
  return `${lines.join('\n')}\n`
}

export function buildSitemap(siteUrl: string): string {
  const urls = PUBLIC_PAGES.map(path => `  <url><loc>${siteUrl}${path === '/' ? '/' : path}</loc></url>`)
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n')
}
