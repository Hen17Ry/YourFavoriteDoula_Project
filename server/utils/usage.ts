import type { PrismaClient } from '../../prisma/generated/client'
import { isPublicPage } from '../../shared/utils/public-pages'

/**
 * Fréquentation : combien de fois chaque page publique a été ouverte, par jour. Ni cookie, ni adresse, ni appareil, ni parcours : deux visites
 * de la même personne comptent deux fois, et rien ne permet de le savoir. Les pages privées ne sont jamais comptées.
 */
const DAY = 24 * 60 * 60_000
const KEEP = 400 * DAY
const ROBOTS = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|headless|lighthouse/i
const waiting = new Map<string, number>()

/** Un article reste un article : son titre dirait de quoi la visiteuse se soucie. */
export function getUsagePage(path: string): string | null {
  const page = path.split(/[?#]/)[0]!
  if (!isPublicPage(page)) return null
  return page.startsWith('/articles/') ? '/articles/…' : page
}

export function countView({ method, path, status, mode, agent }: { method: string, path: string, status: number, mode?: string, agent?: string }): void {
  // « navigate » : une page ouverte, pas un fichier ni une donnée
  if (method !== 'GET' || status !== 200 || mode !== 'navigate' || !agent || ROBOTS.test(agent)) return
  const page = getUsagePage(path)
  if (page) waiting.set(page, (waiting.get(page) ?? 0) + 1)
}

export async function flushUsage(db: PrismaClient, now = new Date()): Promise<void> {
  const rows = [...waiting], day = new Date(now.toISOString().slice(0, 10))
  waiting.clear()
  for (const [page, views] of rows) {
    await db.usageDay.upsert({ where: { day_page: { day, page } }, create: { day, page, views }, update: { views: { increment: views } } }).catch(() => {
      waiting.set(page, (waiting.get(page) ?? 0) + views)
    })
  }
}

export const purgeUsage = (db: PrismaClient, now = new Date()) => db.usageDay.deleteMany({ where: { day: { lt: new Date(now.getTime() - KEEP) } } })

/** Les 30 derniers jours, en totaux seulement. */
export async function readUsage(db: PrismaClient, now = new Date()) {
  const since = new Date(now.getTime() - 30 * DAY), gte = { gte: since }
  const [pages, accounts, calls, sales] = await Promise.all([
    db.usageDay.groupBy({ by: ['page'], where: { day: gte }, _sum: { views: true } }),
    db.user.count({ where: { role: 'MOTHER', createdAt: gte } }),
    db.discoveryCall.count({ where: { createdAt: gte } }),
    db.order.count({ where: { createdAt: gte, status: { in: ['PAID', 'PARTIALLY_PAID'] } } }),
  ])
  return { accounts, calls, sales, pages: pages.map(({ page, _sum }) => ({ page, views: _sum.views ?? 0 })).sort((a, b) => b.views - a.views) }
}
