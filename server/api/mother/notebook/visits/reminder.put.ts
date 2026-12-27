import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { wakeWorker } from '../../../../utils/call-queue'
import { readInput } from '../../../../utils/input'
import { reminderSchema } from '../../../../utils/notebook-input'
import { setReminder } from '../../../../utils/visits'
import { usePrisma } from '../../../../utils/prisma'

/** Un rappel facultatif, éteint au départ. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, reminderSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    const result = await setReminder(usePrisma(), userId, input)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    wakeWorker(event)
    return { ok: true }
  })
})
