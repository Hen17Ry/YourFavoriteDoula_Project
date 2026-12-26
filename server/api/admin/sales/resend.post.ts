import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { renewProposal } from '../../../utils/proposals'

const schema = z.strictObject({ id: z.uuid() })

/** Envoie un nouveau lien, toujours à l'adresse de l'appel. Expirée : au prix du jour. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const code = await renewProposal(usePrisma(), id, { adminId: userId })
    if (code === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (code !== 'sent') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code } })
    wakeWorker(event)
    return { ok: true }
  })
})
