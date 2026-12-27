import { createError, getValidatedQuery } from 'h3'
import { z } from 'zod'
import { readArticle } from '../../utils/contents/published'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ slug: z.string().regex(/^[a-z0-9-]{1,100}$/) })

export default defineEventHandler(async (event) => {
  const query = await getValidatedQuery(event, value => schema.safeParse(value))
  const article = query.success ? await readArticle(usePrisma(), query.data.slug) : null
  if (!article) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return article
})
