import type { H3Event } from 'h3'
import { createError } from 'h3'
import { z } from 'zod'
import { getEnv, isLocalSite } from './env'

export const pageIdSchema = z.string().regex(/^test_page_[\w-]{43}$/)

/** Hors de cette machine, la page de test n'existe pas. */
export function requireTestPayment(_event: H3Event): void {
  if (!isLocalSite(getEnv().APP_URL)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
}
