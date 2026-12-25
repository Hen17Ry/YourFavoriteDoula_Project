import contents from '../../../../i18n/contenus/fr.json'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { countOldCalls } from '../../../utils/call-retention'
import { usePrisma } from '../../../utils/prisma'
import { getActiveRetention, readSettings } from '../../../utils/settings'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => {
    const settings = await readSettings(usePrisma())
    const proposedDays = settings.callRetentionDays ?? contents.callRetentionDays.value
    return {
      settings,
      fallback: { contactEmail: contents.contactEmail.value as string | null, callRetentionDays: contents.callRetentionDays.value },
      /** Null : la suppression automatique ne marche pas encore. */
      activeRetention: getActiveRetention(settings),
      /** Appels qui seraient effacés avec cette durée. */
      oldCalls: await countOldCalls(usePrisma(), proposedDays),
    }
  })
})
