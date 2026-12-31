import { createError } from 'h3'
import { z } from 'zod'
import { nameSchema, RETENTION } from '../../../../shared/utils/admin'
import { CALL_LENGTHS } from '../../../../shared/utils/calls'
import { LEAD_DAYS } from '../../../../shared/utils/program'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { emailSchema, readInput } from '../../../utils/input'
import { saveLeadDays } from '../../../utils/module-openings'
import { usePrisma } from '../../../utils/prisma'
import { hasRooms, useRooms } from '../../../utils/rooms'
import { isRecorderReady } from '../../../utils/rooms/recordings'
import { logSecurity } from '../../../utils/security-log'
import { forgetSite, saveCompanySettings, switchOption } from '../../../utils/settings'

const schema = z.union([
  z.strictObject({ minNoticeHours: z.number().int().min(1).max(336), openDays: z.number().int().min(1).max(90) }),
  z.strictObject({ callMinutes: z.number().int().refine(value => CALL_LENGTHS.includes(value)) }),
  z.strictObject({ firstReminderHours: z.number().int().min(3).max(72), lastReminderMinutes: z.number().int().min(15).max(120), pushReminderMinutes: z.number().int().min(5).max(30) }).refine(({ lastReminderMinutes, pushReminderMinutes }) => pushReminderMinutes < lastReminderMinutes),
  z.strictObject({ moduleLeadDays: z.number().int().min(LEAD_DAYS.min).max(LEAD_DAYS.max) }),
  z.strictObject({ contactEmail: emailSchema.nullable() }),
  z.strictObject({ replyEmail: emailSchema.nullable() }),
  z.strictObject({ replyHours: z.number().int().min(1).max(240) }),
  z.strictObject({ backupLink: z.boolean() }),
  z.strictObject({ recording: z.boolean() }),
  z.strictObject({ recordingDays: z.number().int().min(1).max(90) }),
  z.strictObject({ absenceLimit: z.number().int().min(1).max(10) }),
  z.strictObject({
    callRetentionDays: z.number().int().min(RETENTION[0]).max(RETENTION[1]),
    retentionReviewedBy: nameSchema.nullable(),
    retentionReviewedOn: z.iso.date().refine(day => Date.parse(day) <= Date.now()).nullable(),
  }).refine(({ retentionReviewedBy, retentionReviewedOn }) => (retentionReviewedBy === null) === (retentionReviewedOn === null)),
  z.strictObject({
    messageRetentionDays: z.number().int().min(RETENTION[0]).max(RETENTION[1]),
    messageRetentionReviewedBy: nameSchema.nullable(),
    messageRetentionReviewedOn: z.iso.date().refine(day => Date.parse(day) <= Date.now()).nullable(),
  }).refine(row => (row.messageRetentionReviewedBy === null) === (row.messageRetentionReviewedOn === null)),
])

/** Un groupe de réglages à la fois. Enregistrer une durée n'efface rien : l'activation est à part, dans retention.post.ts. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const patch = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if ('moduleLeadDays' in patch) await saveLeadDays(usePrisma(), userId, patch.moduleLeadDays)
    else if ('backupLink' in patch) await switchOption(usePrisma(), userId, 'backupLink', patch.backupLink)
    else if ('recording' in patch) {
      // Sans service prêt, une séance promettrait un enregistrement qui n'existerait pas
      if (patch.recording && !await isRecorderReady(hasRooms() ? useRooms() : null)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'recorder' } })
      await switchOption(usePrisma(), userId, 'recording', patch.recording)
    }
    else await saveCompanySettings(usePrisma(), userId, patch)
    forgetSite()
    logSecurity('settings_changed', { userId })
    return { ok: true }
  })
})
