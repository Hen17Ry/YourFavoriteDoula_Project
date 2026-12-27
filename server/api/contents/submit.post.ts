import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { wakeWorker } from '../../utils/call-queue'
import { submitContent } from '../../utils/contents/drafts'
import { idSchema, readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

/** Envoie un texte à la relecture. Le texte est figé : c'est lui, et lui seul, qui sera approuvé. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'draftsByUser', actor.userId)
    const result = await submitContent(usePrisma(), actor, id)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status, fields: result.fields } })
    wakeWorker(event)
    return { ok: true }
  })
})
