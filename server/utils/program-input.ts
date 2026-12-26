import type { H3Event } from 'h3'
import { createError } from 'h3'
import { z } from 'zod'
import type { Auth } from './auth'
import { getEnv, isLocalSite } from './env'
import { usePrisma } from './prisma'
import { openModule } from './program'
import type { OpenedModule } from './program'

export const slugSchema = z.string().regex(/^[a-z-]{1,60}$/)
/** Les textes provisoires ne se montrent que sur cette machine. */
export const programOptions = () => ({ showDrafts: isLocalSite(getEnv().APP_URL) })

/** Un module ouvert, ou un refus. Un module qui n'existe pas : 404. Un module fermé : 403, sans rien dire de son contenu. */
export async function requireModule(_event: H3Event, auth: Auth, slug: string): Promise<Extract<OpenedModule, { status: 'open' }>> {
  const opened = await openModule(usePrisma(), auth, slug, programOptions())
  if (!opened) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  if (opened.status !== 'open') throw createError({ statusCode: 403, statusMessage: 'Forbidden', data: { code: 'module-closed' } })
  return opened
}
