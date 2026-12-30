import { z } from 'zod'

/** Jeton d'un lien personnel. Toujours dans le corps de la requête : une adresse finit dans les journaux. */
export const tokenSchema = z.string().regex(/^[\w-]{43}$/)
