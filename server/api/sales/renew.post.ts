import { createError } from 'h3'
import { z } from 'zod'
import { enforceSubjectLimit, orUnavailable } from '../../utils/auth'
import { tokenSchema } from '../../utils/link-token'
import { wakeWorker } from '../../utils/call-queue'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { requireProposalLink } from '../../utils/proposal-link'
import { renewProposal } from '../../utils/proposals'

const schema = z.strictObject({ token: tokenSchema })

/** Proposition expirée : un nouveau lien part à l'adresse de l'appel, jamais ailleurs. La réponse ne la montre pas. */
export default defineEventHandler(async (event) => {
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    const id = await requireProposalLink(event, token)
    await enforceSubjectLimit(event, 'saleStarts', id)
    const code = await renewProposal(usePrisma(), id, 'MOTHER')
    if (code !== 'sent') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: code === 'unknown' ? 'unavailable' : code } })
    wakeWorker(event)
    return { ok: true }
  })
})
