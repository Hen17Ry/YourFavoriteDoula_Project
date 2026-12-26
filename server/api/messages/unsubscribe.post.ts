import { getQuery, getRequestHeader } from 'h3'
import { z } from 'zod'
import { orUnavailable } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { stopWeekly } from '../../utils/weekly'

const token = z.string().regex(/^[\w-]{43}$/)

/**
 * Arrête le message de la semaine, sans connexion. Deux entrées : la page /arret-messages, et la messagerie, qui envoie un
 * POST vers l'adresse de l'en-tête List-Unsubscribe (RFC 8058). Une visite est un GET : elle n'arrive jamais ici. La réponse
 * est toujours la même : elle ne dit pas si le lien est connu.
 */
export default defineEventHandler(async (event) => {
  const isPage = /^application\/json(?:;|$)/i.test(getRequestHeader(event, 'content-type') ?? '')
  const value = isPage ? (await readInput(event, z.strictObject({ token }))).token : token.safeParse(getQuery(event).jeton).data
  if (value) await orUnavailable(() => stopWeekly(usePrisma(), value))
  return { ok: true }
})
