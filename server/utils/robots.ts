import { isPublicPage, PUBLIC_PAGES } from '../../shared/utils/public-pages'

/** « noindex » partout, sauf sur les pages publiques d'un site dont tous les contenus sont relus. */
export function getRobotsTag(path: string, publishable: boolean): string | undefined {
  return publishable && isPublicPage(path.split('?')[0]!) ? undefined : 'noindex, nofollow'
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

export function buildSitemap(siteUrl: string, more: { path: string, updatedAt?: Date }[] = []): string {
  const pages: { path: string, updatedAt?: Date }[] = [...PUBLIC_PAGES.map(path => ({ path })), ...more]
  const urls = pages.map(({ path, updatedAt }) => `  <url><loc>${siteUrl}${path}</loc>${updatedAt ? `<lastmod>${updatedAt.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`)
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n')
}
