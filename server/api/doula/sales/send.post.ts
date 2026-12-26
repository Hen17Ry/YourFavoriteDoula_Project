import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { readInput } from '../../../utils/input'
import { hasPayments } from '../../../utils/payments'
import { usePrisma } from '../../../utils/prisma'
import { proposalSchema } from '../../../utils/proposal-input'
import { sendProposal } from '../../../utils/proposals'

/** Envoie une proposition après son propre appel. Le prix n'est pas dans la demande : un champ en trop est refusé. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { callId, ...choice } = await readInput(event, proposalSchema)
  // Sans prestataire, personne ne pourrait payer : rien ne part
  if (!hasPayments()) throw createError({ statusCode: 503, statusMessage: 'Service Unavailable' })
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const code = await sendProposal(usePrisma(), userId, { callId, ...choice })
    // L'appel d'une autre doula répond comme un appel qui n'existe pas
    if (code === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (code !== 'sent') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code } })
    wakeWorker(event)
    return { ok: true }
  })
})
