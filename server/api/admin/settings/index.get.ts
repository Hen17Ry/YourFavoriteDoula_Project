import contents from '../../../../i18n/contenus/fr.json'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { countOldCalls } from '../../../utils/call-retention'
import { countOldMessages } from '../../../utils/message-retention'
import { readLeadDays } from '../../../utils/module-openings'
import { usePrisma } from '../../../utils/prisma'
import { getActiveMessageRetention, getActiveRetention, getReviewedMessageRetention, getReviewedRetention, readSettings } from '../../../utils/settings'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => {
    const settings = await readSettings(usePrisma())
    const proposedDays = settings.callRetentionDays ?? contents.callRetentionDays.value
    return {
      settings,
      /** Un module s'ouvre ce nombre de jours avant sa séance. */
      moduleLeadDays: await readLeadDays(usePrisma()),
      fallback: { callRetentionDays: contents.callRetentionDays.value, messageRetentionDays: contents.messageRetentionDays.value },
      /** Null : la suppression automatique ne marche pas encore. */
      activeRetention: getActiveRetention(settings),
      /** Prête à être activée : un juriste l'a relue. */
      isReviewed: getReviewedRetention(settings) !== null,
      /** Appels qui seraient effacés avec cette durée. */
      oldCalls: await countOldCalls(usePrisma(), proposedDays),
      messages: {
        active: getActiveMessageRetention(settings), isReviewed: getReviewedMessageRetention(settings) !== null,
        old: await countOldMessages(usePrisma(), settings.messageRetentionDays ?? contents.messageRetentionDays.value),
      },
    }
  })
})
