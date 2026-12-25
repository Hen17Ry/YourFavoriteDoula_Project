import type { H3Event } from 'h3'
import { createError, getQuery, getRequestHeader, readBody } from 'h3'
import { z } from 'zod'

export const emailSchema = z.string().max(254).trim().toLowerCase().pipe(z.email())
export const codeSchema = z.string().regex(/^\d{6}$/)
/** Code de l'application, ou code de secours. */
export const factorSchema = z.union([z.strictObject({ code: codeSchema }), z.strictObject({ recoveryCode: z.string().min(12).max(20) })])
/** Vérifiée ensuite par getReturnPath(). */
export const returnSchema = z.string().max(200).optional()

/** Lit un corps JSON avec un schéma strict. L'erreur ne répète jamais ce qui a été envoyé. */
export async function readInput<T extends z.ZodType>(event: H3Event, schema: T): Promise<z.output<T>> {
  const isJson = /^application\/json(?:;|$)/i.test(getRequestHeader(event, 'content-type') ?? '')
  const result = isJson ? schema.safeParse(await readBody(event).catch(() => undefined)) : undefined
  if (!result?.success) throw createError({ statusCode: 400, statusMessage: 'Bad Request', data: { code: 'invalid' } })
  return result.data
}

/** Lit l'adresse d'une requête avec un schéma strict. Un identifiant mal écrit répond comme une donnée qui n'existe pas. */
export function readQuery<T extends z.ZodType>(event: H3Event, schema: T): z.output<T> {
  const result = schema.safeParse(getQuery(event))
  if (!result.success) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return result.data
}
export const idSchema = z.strictObject({ id: z.uuid() })
