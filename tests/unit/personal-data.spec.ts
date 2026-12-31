import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

/**
 * Tables qui contiennent un lien vers un compte. Si ce test échoue, une table a été ajoutée : mettre à jour
 * buildExport(), deleteAccount() et docs/points-juridiques.md, puis cette liste.
 */
it('chaque table liée à un compte est connue de l\'export et de la suppression', async () => {
  const schema = await readFile('prisma/schema.prisma', 'utf8')
  const linked = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].filter(([, , body]) => /\sUser\??\s+@relation/.test(body!)).map(([, name]) => name)
  expect(linked).toEqual([
    'DoulaInvitation', 'AccountNotice', 'MailRefusal', 'TwoFactor', 'Consent', 'Journey', 'DiscoveryCall', 'CallNotice', 'DoulaCalendar', 'Cohort', 'Proposal', 'Order', 'Enrollment', 'ModuleProgress',
    'Appointment', 'AgendaNotice', 'Message', 'Conversation', 'MessageShare', 'ReplyTemplate', 'HelpRequest', 'MessagePreference', 'PushSubscription', 'WeeklyMessageDelivery', 'Plan', 'MedicalVisit', 'NotebookShare', 'Content', 'Reviewer', 'DoulaProfile', 'RoomMember', 'CallQuestion', 'Recording',
  ])
})
