import { createError, getValidatedQuery } from 'h3'
import { z } from 'zod'
import { LEGAL_PAGES } from '../../../shared/utils/content-fields'
import type { LegalKey } from '../../../shared/utils/content-fields'
import { readLegal } from '../../utils/contents/published'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ page: z.enum(Object.keys(LEGAL_PAGES) as [LegalKey]) })

/** Une page légale publiée. 503 : elle n'est pas encore en ligne, ou la base n'a jamais répondu. */
export default defineEventHandler(async (event) => {
  const query = await getValidatedQuery(event, value => schema.safeParse(value))
  if (!query.success) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  const page = await readLegal(usePrisma(), query.data.page)
  if (!page) throw createError({ statusCode: 503, statusMessage: 'Service Unavailable' })
  return page
})
