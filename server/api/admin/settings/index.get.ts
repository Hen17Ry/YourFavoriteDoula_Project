import { orUnavailable, requireRole } from '../../../utils/auth'
import { countOldCalls } from '../../../utils/call-retention'
import { countOldMessages } from '../../../utils/message-retention'
import { readLeadDays } from '../../../utils/module-openings'
import { usePrisma } from '../../../utils/prisma'
import { hasRooms, useRooms } from '../../../utils/rooms'
import { isRecorderReady } from '../../../utils/rooms/recordings'
import { getActiveMessageRetention, getActiveRetention, getReviewedMessageRetention, getReviewedRetention, PROPOSED_DAYS, readSettings } from '../../../utils/settings'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => {
    const settings = await readSettings(usePrisma())
    const proposedDays = settings.callRetentionDays ?? PROPOSED_DAYS.calls
    return {
      settings,
      /** Le service d'enregistrement répond : sans lui, le réglage ne s'allume pas. */
      isRecorderReady: await isRecorderReady(hasRooms() ? useRooms() : null),
      /** Un module s'ouvre ce nombre de jours avant sa séance. */
      moduleLeadDays: await readLeadDays(usePrisma()),
      fallback: { callRetentionDays: PROPOSED_DAYS.calls, messageRetentionDays: PROPOSED_DAYS.messages },
      /** Null : la suppression automatique ne marche pas encore. */
      activeRetention: getActiveRetention(settings),
      /** Prête à être activée : un juriste l'a relue. */
      isReviewed: getReviewedRetention(settings) !== null,
      /** Appels qui seraient effacés avec cette durée. */
      oldCalls: await countOldCalls(usePrisma(), proposedDays),
      messages: {
        active: getActiveMessageRetention(settings), isReviewed: getReviewedMessageRetention(settings) !== null,
        old: await countOldMessages(usePrisma(), settings.messageRetentionDays ?? PROPOSED_DAYS.messages),
      },
    }
  })
})
