import { z } from 'zod'

/** Aucun prix ici : le serveur le lit dans l'offre. */
export const proposalSchema = z.strictObject({
  callId: z.uuid(),
  offerId: z.uuid(),
  cohortId: z.uuid().nullable(),
  installments: z.union([z.literal(1), z.literal(3)]),
})
