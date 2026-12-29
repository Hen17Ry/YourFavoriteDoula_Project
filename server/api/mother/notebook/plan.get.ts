import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readQuery } from '../../../utils/input'
import { readPlan } from '../../../utils/notebook'
import { planKind } from '../../../utils/notebook-input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ type: planKind })

/** Un de ses plans, avec les questions publiées. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { type } = readQuery(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookReadsByUser', userId)
    return readPlan(usePrisma(), userId, type)
  })
})
