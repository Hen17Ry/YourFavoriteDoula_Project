import { z } from 'zod'
import { orUnavailable } from '../../utils/auth'
import { tokenSchema } from '../../utils/link-token'
import { readTermsVersions } from '../../utils/contents/published'
import { readInput } from '../../utils/input'
import { isLivePayment } from '../../utils/payments'
import { usePrisma } from '../../utils/prisma'
import { requireProposalLink } from '../../utils/proposal-link'
import { readProposal } from '../../utils/proposals'

const schema = z.strictObject({ token: tokenSchema })

/** Montre la proposition d'un lien personnel. Ne change rien. Ni prénom, ni e-mail : un lien peut être transféré par erreur. */
export default defineEventHandler(async (event) => {
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    const id = await requireProposalLink(event, token)
    return { ...await readProposal(usePrisma(), id), versions: await readTermsVersions(usePrisma()), isTest: !isLivePayment() }
  })
})
