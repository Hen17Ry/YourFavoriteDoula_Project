import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, getIpMark, openSession, orUnavailable } from '../../utils/auth'
import { tokenSchema } from '../../utils/link-token'
import { acceptInvitation } from '../../utils/doulas'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ token: tokenSchema })

/** Accepte une invitation, une seule fois. La session ouverte s'arrête à la double authentification, obligatoire. */
export default defineEventHandler(async (event) => {
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'invitationByIp')
    const userId = await acceptInvitation(usePrisma(), token)
    const next = userId && await openSession(event, userId, 'invitation')
    if (next) {
      logSecurity('invitation_accepted', { userId, ip: getIpMark(event) })
      return { next }
    }
    logSecurity('invitation_failed', { ip: getIpMark(event), reason: 'expired' })
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'expired' } })
  })
})
