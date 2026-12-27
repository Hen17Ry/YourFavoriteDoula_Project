import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { ensureProfile } from '../../../utils/contents/drafts'
import { forgetLibrary } from '../../../utils/contents/published'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ agreed: z.boolean() })

/** Son accord pour montrer sa photo. Retiré : son profil disparaît du site aussitôt. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { agreed } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const db = usePrisma()
    await ensureProfile(db, userId)
    await db.doulaProfile.update({ where: { doulaId: userId }, data: { photoAgreedAt: agreed ? new Date() : null } })
    forgetLibrary()
    return { ok: true }
  })
})
