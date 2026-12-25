import { createError } from 'h3'
import { z } from 'zod'
import { getIpMark, orUnavailable } from '../../utils/auth'
import { requireCallLink, tokenSchema } from '../../utils/call-link'
import { wakeWorker } from '../../utils/call-queue'
import { cancelCall } from '../../utils/calls'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ token: tokenSchema })

export default defineEventHandler(async (event) => {
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    const call = await requireCallLink(event, token)
    if (!await cancelCall(usePrisma(), call, 'GUEST')) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    wakeWorker(event)
    logSecurity('call_cancelled', { ip: getIpMark(event), reason: 'guest' })
    return { ok: true }
  })
})
