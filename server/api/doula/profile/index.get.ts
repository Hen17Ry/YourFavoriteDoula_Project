import { orUnavailable, requireRole } from '../../../utils/auth'
import { ensureProfile } from '../../../utils/contents/drafts'
import { usePrisma } from '../../../utils/prisma'

/** Où est son profil, et si elle accepte que sa photo soit montrée. Le texte se lit avec /api/contents/detail. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    const db = usePrisma(), id = await ensureProfile(db, userId)
    const { photoAgreedAt, trainingSeenAt } = await db.doulaProfile.findUniqueOrThrow({ where: { doulaId: userId } })
    return { id, photoAgreed: photoAgreedAt !== null, trainingSeen: trainingSeenAt !== null }
  })
})
