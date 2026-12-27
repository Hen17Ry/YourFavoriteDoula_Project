import { readArticles, readDoulas } from '../utils/contents/published'
import { getEnv } from '../utils/env'
import { usePrisma } from '../utils/prisma'
import { buildSitemap } from '../utils/robots'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  const db = usePrisma(), articles = await readArticles(db)
  return buildSitemap(getEnv().APP_URL, [
    ...(await readDoulas(db)).length > 1 ? [{ path: '/doulas' }] : [],
    ...articles.length ? [{ path: '/articles' }] : [],
    ...articles.map(({ slug, updatedAt }) => ({ path: `/articles/${slug}`, updatedAt })),
  ])
})
