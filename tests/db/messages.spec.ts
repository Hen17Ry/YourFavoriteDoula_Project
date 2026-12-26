import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import type { Mail } from '../../server/utils/mail'
import { deliverAccountNotice, findDueAccountNotices } from '../../server/utils/account-notices'
import { deleteAccount } from '../../server/utils/accounts'
import { reassignClient } from '../../server/utils/departure'
import { askHelp, closeHelp, listHelp } from '../../server/utils/help'
import { countOldMessages, purgeMessages } from '../../server/utils/message-retention'
import { readMessageTotals } from '../../server/utils/message-totals'
import { countUnread, editMessage, listThreads, markRead, readDoulaThread, readMotherThread, sendMessage, settleThread, shareOldMessages } from '../../server/utils/messages'
import { addTemplate, listTemplates, removeTemplate, saveTemplate } from '../../server/utils/reply-templates'
import { TEMPLATE_MAX } from '../../shared/utils/messages'
import { createCallDoula, createMessage, createOffer, createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
// Un mercredi : les heures ouvrées se comptent sans week-end
const now = new Date('2027-01-13T09:00:00Z')
const after = (ms: number) => new Date(now.getTime() + ms)

async function follow(doulaId?: string) {
  const mother = await createUser(), offer = await createOffer(), doula = doulaId ?? (await createCallDoula()).id
  const enrollment = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: doula, includedAppointments: 5, startsAt: after(-DAY), endsAt: after(200 * DAY) } })
  const thread = { motherId: mother.id, doulaId: doula }
  const ask = (text: string, time = now, sendId = randomUUID()) => sendMessage(db, thread, mother.id, { sendId, text }, time)
  const reply = (text: string, time = now) => sendMessage(db, thread, doula, { sendId: randomUUID(), text }, time)
  return { mother, doula, enrollment, thread, ask, reply }
}
const texts = (page: { messages: { text: string }[] } | null) => page?.messages.map(({ text }) => text)

describe('écrire', () => {
  it('chiffré dans la base, lisible des deux côtés', async () => {
    const { mother, doula, enrollment, ask, reply } = await follow()
    await ask('Question très reconnaissable')
    await reply('Réponse', after(MINUTE))
    const rows = await db.message.findMany({ where: { motherId: mother.id } })
    expect(JSON.stringify(rows)).not.toMatch(/reconnaissable|Réponse/)
    expect(texts(await readMotherThread(db, mother.id, {}, after(HOUR)))).toEqual(['Question très reconnaissable', 'Réponse'])
    expect(texts(await readDoulaThread(db, doula, enrollment.id, {}, after(HOUR)))).toEqual(['Question très reconnaissable', 'Réponse'])
  })

  it('le même envoi, répété cinq fois en même temps : un seul message, un seul avis', async () => {
    const { mother, doula, ask } = await follow(), sendId = randomUUID()
    const results = await Promise.all(Array.from({ length: 5 }, () => ask('Une fois', now, sendId)))
    expect(new Set(results.map(result => result.status === 'done' && result.message.id)).size).toBe(1)
    expect(await db.message.count({ where: { motherId: mother.id } })).toBe(1)
    expect(await db.accountNotice.count({ where: { userId: doula, kind: 'MESSAGE_WAITING' } })).toBe(1)
  })

  it('ni à une autre doula, ni après la fin de l\'accès, ni à une doula arrêtée', async () => {
    const { mother, doula, enrollment, ask } = await follow(), other = await createCallDoula()
    expect((await sendMessage(db, { motherId: mother.id, doulaId: other.id }, mother.id, { sendId: randomUUID(), text: 'x' }, now)).status).toBe('closed')
    expect((await sendMessage(db, { motherId: mother.id, doulaId: other.id }, other.id, { sendId: randomUUID(), text: 'x' }, now)).status).toBe('closed')
    expect((await ask('x', after(300 * DAY))).status).toBe('closed')
    await db.user.update({ where: { id: doula }, data: { staffStatus: 'DISABLED' } })
    expect((await ask('x')).status).toBe('closed')
    expect((await readMotherThread(db, mother.id, {}, now))!.writing).toBe('changing')
    expect(await readDoulaThread(db, other.id, enrollment.id, {}, now)).toBeNull()
    // Son accès terminé, la mère lit toujours ses échanges
    expect(await readMotherThread(db, mother.id, {}, after(300 * DAY))).toMatchObject({ writing: 'ended' })
  })

  it('un message se corrige pendant quinze minutes, si la doula ne l\'a pas lu', async () => {
    const { mother, thread, ask, enrollment } = await follow()
    const sent = await ask('Avent'), id = sent.status === 'done' ? sent.message.id : ''
    expect(await editMessage(db, (await createUser()).id, id, 'Volé', after(MINUTE))).toBe('unknown')
    expect(await editMessage(db, mother.id, id, 'Avant', after(14 * MINUTE))).toBe('done')
    expect(await editMessage(db, mother.id, id, 'Trop tard', after(15 * MINUTE))).toBe('late')
    // La page de la doula date d'avant la correction : elle n'a pas lu ce qui est écrit maintenant
    await markRead(db, thread, thread.doulaId, after(10 * MINUTE), after(14 * MINUTE))
    expect(await db.message.findUnique({ where: { id } })).toMatchObject({ readAt: null })
    await markRead(db, thread, thread.doulaId, after(14 * MINUTE), after(14 * MINUTE))
    expect(await editMessage(db, mother.id, id, 'Lu', after(14 * MINUTE))).toBe('late')
    expect(texts(await readDoulaThread(db, thread.doulaId, enrollment.id, {}, after(HOUR)))).toEqual(['Avant'])
  })

  it('cent messages : les plus récents, puis les précédents, sans trou ni double', async () => {
    const { mother, thread } = await follow()
    for (let i = 0; i < 100; i += 20) await Promise.all(Array.from({ length: 20 }, (_, n) => createMessage({ ...thread, senderId: mother.id, text: `${i + n}`, createdAt: after((i + n) * 1000) })))
    const last = (await readMotherThread(db, mother.id, {}, after(DAY)))!
    const first = (await readMotherThread(db, mother.id, { before: last.messages[0]!.id }, after(DAY)))!
    expect([last.hasMore, first.hasMore]).toEqual([true, false])
    expect([...texts(first)!, ...texts(last)!]).toEqual(Array.from({ length: 100 }, (_, i) => `${i}`))
    const { mother: other } = await follow()
    expect(texts(await readMotherThread(db, other.id, { before: last.messages[0]!.id }, after(DAY)))).toEqual([])
  })
})

describe('attente', () => {
  it('la plus longue d\'abord ; une réponse ou « pas besoin de réponse » la termine', async () => {
    const a = await follow(), b = await follow(a.doula), c = await follow(a.doula)
    await b.ask('B', after(-30 * HOUR))
    await a.ask('A', after(-2 * HOUR))
    const list = () => listThreads(db, a.doula, now)
    expect((await list()).map(({ id, waiting, isLate }) => [id, waiting, isLate])).toEqual([[b.enrollment.id, 1, true], [a.enrollment.id, 1, false], [c.enrollment.id, 0, false]])
    // Une réponse écrite sans avoir lu : le message attend toujours
    await b.reply('Réponse', after(-HOUR))
    expect((await list())[0]).toMatchObject({ id: b.enrollment.id, waiting: 1 })
    await markRead(db, b.thread, b.doula, now, now)
    expect((await list())[0]).toMatchObject({ id: a.enrollment.id })
    await settleThread(db, a.thread, now, now)
    expect((await list()).every(({ waiting }) => waiting === 0)).toBe(true)
    await a.ask('Encore', after(-MINUTE))
    expect((await list()).find(({ id }) => id === a.enrollment.id)).toMatchObject({ waiting: 1 })
  })

  it('l\'administrateur : un nombre et une date, rien d\'autre', async () => {
    const { ask, mother } = await follow()
    const old = new Date('2020-06-01T10:00:00Z')
    const before = await readMessageTotals(db, now)
    await ask('Secret', old)
    const totals = await readMessageTotals(db, now)
    expect(Object.keys(totals).sort()).toEqual(['since', 'waiting'])
    expect(totals.since).toEqual(old)
    expect(totals.waiting).toBeGreaterThan(before.waiting - 1)
    await db.message.deleteMany({ where: { motherId: mother.id } })
  })

  it('doula absente : son jour de retour, même avec deux absences qui se suivent', async () => {
    const { mother, doula } = await follow()
    const block = (firstDay: string, lastDay: string, endMinute = 1440) => db.availabilityException.create({ data: { doulaId: doula, kind: 'BLOCKED', firstDay: new Date(firstDay), lastDay: new Date(lastDay), startMinute: 0, endMinute } })
    const back = async () => (await readMotherThread(db, mother.id, {}, now))!.backOn
    await block('2027-01-13', '2027-01-13', 720)
    expect(await back()).toBeNull()
    await block('2027-01-12', '2027-01-15')
    await block('2027-01-16', '2027-01-18')
    expect(await back()).toBe('2027-01-19')
  })
})

describe('« un message t\'attend »', () => {
  const run = async (userId: string, time: Date) => {
    const mails: Mail[] = [], mine = new Set((await db.accountNotice.findMany({ where: { userId } })).map(({ id }) => id))
    for (const { id } of (await findDueAccountNotices(db, time)).filter(({ id }) => mine.has(id))) await deliverAccountNotice(db, id, async mail => void mails.push(mail), 'https://site.example', time)
    return mails
  }
  it('dix messages rapprochés : un e-mail, sans contenu, puis un autre une heure plus tard au plus tôt', async () => {
    const { doula, ask } = await follow()
    for (let i = 0; i < 10; i++) await ask(`Secret ${i}`, after(i * 10_000))
    expect(await run(doula, after(4 * MINUTE))).toHaveLength(0)
    const [mail, ...rest] = await run(doula, after(6 * MINUTE))
    expect(rest).toHaveLength(0)
    expect(JSON.stringify(mail)).not.toMatch(/Secret|Test/)
    await ask('Encore', after(10 * MINUTE))
    expect(await run(doula, after(50 * MINUTE))).toHaveLength(0)
    expect(await run(doula, after(70 * MINUTE))).toHaveLength(1)
  })

  it('déjà lu, ou cliente confiée à une autre : rien ne part', async () => {
    const a = await follow(), b = await follow()
    await a.ask('Lu')
    await markRead(db, a.thread, a.doula, after(MINUTE), after(MINUTE))
    expect(await run(a.doula, after(HOUR))).toHaveLength(0)
    await b.ask('Partie')
    await reassignClient(db, redis, (await createUser('ADMIN')).id, b.enrollment.id, (await createCallDoula()).id, [], after(MINUTE))
    expect((await run(b.doula, after(HOUR))).filter(({ subject }) => /message/i.test(subject))).toHaveLength(0)
  })
})

describe('changement de doula', () => {
  it('l\'ancienne perd tout, la nouvelle ne lit l\'ancien échange qu\'avec l\'accord de la mère, retiré à tout moment', async () => {
    const { mother, doula: before, enrollment, thread, ask } = await follow(), next = await createCallDoula(), admin = await createUser('ADMIN')
    await ask('Secret d\'avant')
    expect(await reassignClient(db, redis, admin.id, enrollment.id, next.id, [], now)).toBe('done')

    expect(await readDoulaThread(db, before, enrollment.id, {}, now)).toBeNull()
    expect(await readDoulaThread(db, before, enrollment.id, { old: true }, now)).toBeNull()
    expect(await listThreads(db, before, now)).toEqual([])
    expect((await sendMessage(db, thread, before, { sendId: randomUUID(), text: 'Encore moi' }, now)).status).toBe('closed')

    const read = (old = false) => readDoulaThread(db, next.id, enrollment.id, { old }, now)
    expect(await read()).toMatchObject({ messages: [], hasOld: false })
    expect(await read(true)).toBeNull()
    const view = (await readMotherThread(db, mother.id, {}, now))!
    expect(view).toMatchObject({ messages: [], shared: false, past: [{ id: before }] })
    expect(texts(await readMotherThread(db, mother.id, { withDoula: before }, now))).toEqual(['Secret d\'avant'])

    // Un choix fait en pensant à une autre doula ne compte pas
    expect(await shareOldMessages(db, mother.id, before, true, now)).toBe(false)
    expect(await shareOldMessages(db, mother.id, next.id, true, now)).toBe(true)
    await shareOldMessages(db, mother.id, next.id, true, now)
    expect(await db.messageShare.count({ where: { motherId: mother.id } })).toBe(1)
    expect(await read()).toMatchObject({ messages: [], hasOld: true })
    expect(texts(await read(true))).toEqual(['Secret d\'avant'])

    await shareOldMessages(db, mother.id, next.id, false, now)
    expect(await read(true)).toBeNull()
    expect(await read()).toMatchObject({ hasOld: false })

    // Une troisième doula : l'accord donné à la deuxième ne la suit pas
    await shareOldMessages(db, mother.id, next.id, true, now)
    const third = await createCallDoula()
    await reassignClient(db, redis, admin.id, enrollment.id, third.id, [], now)
    expect(await readDoulaThread(db, third.id, enrollment.id, { old: true }, now)).toBeNull()
    expect(await readDoulaThread(db, next.id, enrollment.id, { old: true }, now)).toBeNull()
  })

  it('un accord ne couvre pas ce qui est écrit après lui à une autre doula, même sans passer par l\'administrateur', async () => {
    const { mother, doula: first, enrollment, ask } = await follow(), admin = await createUser('ADMIN'), next = await createCallDoula(), at = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
    await ask('Partagé')
    await reassignClient(db, redis, admin.id, enrollment.id, next.id, [], now)
    await shareOldMessages(db, mother.id, next.id, true, at(1))
    const old = async (minutes: number) => readDoulaThread(db, next.id, enrollment.id, { old: true }, at(minutes))
    expect(texts(await old(2))).toEqual(['Partagé'])
    // Un second accompagnement, plus long, change sa doula actuelle ; puis il s'arrête
    const third = await createCallDoula(), offer = await createOffer()
    const other = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: third.id, startsAt: now, endsAt: new Date(enrollment.endsAt.getTime() + 86_400_000) } })
    expect(await old(3)).toBeNull()
    expect((await sendMessage(db, { motherId: mother.id, doulaId: third.id }, mother.id, { sendId: randomUUID(), text: 'Pour elle seule' }, at(4))).status).toBe('done')
    await db.enrollment.update({ where: { id: other.id }, data: { status: 'ENDED' } })
    expect(await old(5)).toBeNull()
    expect(await readMotherThread(db, mother.id, {}, at(5))).toMatchObject({ shared: false })
    // Un nouveau choix, fait en sachant ce qu'il ouvre
    await shareOldMessages(db, mother.id, next.id, true, at(6))
    expect(texts(await old(7))).toEqual(['Partagé', 'Pour elle seule'])
    expect(first).not.toBe(next.id)
  })

  it('un message envoyé pendant le changement : gardé avant, ou refusé ; jamais chez la mauvaise personne', async () => {
    const admin = await createUser('ADMIN')
    await Promise.all([1, 2, 3, 4].map(async () => {
      const { mother, enrollment, thread, ask } = await follow(), next = await createCallDoula()
      const [sent] = await Promise.all([ask('Au même moment'), reassignClient(db, redis, admin.id, enrollment.id, next.id, [], now)])
      const rows = await db.message.findMany({ where: { motherId: mother.id } })
      expect(rows.map(({ doulaId }) => doulaId)).toEqual(sent.status === 'done' ? [thread.doulaId] : [])
    }))
  })
})

it('réponses types : celles de départ une seule fois, et celle des urgences ne s\'efface pas', async () => {
  const { id } = await createUser('DOULA'), other = await createUser('DOULA')
  await Promise.all([listTemplates(db, id), listTemplates(db, id)])
  const list = await listTemplates(db, id), urgent = list.filter(({ kind }) => kind === 'URGENT')
  expect(urgent).toHaveLength(1)
  expect(new Set(list.map(({ title }) => title)).size).toBe(list.length)
  expect(await removeTemplate(db, id, urgent[0]!.id)).toBe(false)
  expect(await saveTemplate(db, other.id, urgent[0]!.id, { title: 'x', body: 'x' })).toBe(false)
  for (let i = list.length; i < TEMPLATE_MAX; i++) expect(await addTemplate(db, id, { title: `${i}`, body: 'x' })).toBe(true)
  expect(await addTemplate(db, id, { title: 'trop', body: 'x' })).toBe(false)
})

it('« Demander de l\'aide » : une demande à la fois, l\'administrateur prévenu sans aucun détail', async () => {
  const doula = await createUser('DOULA'), admin = await createUser('ADMIN')
  await Promise.all([askHelp(db, doula.id, now), askHelp(db, doula.id, now)])
  const mine = (await listHelp(db)).filter(({ firstName, createdAt }) => firstName === 'Test' && createdAt.getTime() === now.getTime())
  expect(await db.helpRequest.count({ where: { doulaId: doula.id } })).toBe(1)
  expect(Object.keys(mine[0]!).sort()).toEqual(['createdAt', 'firstName', 'id'])
  const notice = await db.accountNotice.findFirstOrThrow({ where: { userId: admin.id, kind: 'HELP_ASKED' } }), mails: Mail[] = []
  await deliverAccountNotice(db, notice.id, async mail => void mails.push(mail), 'https://site.example', after(MINUTE))
  expect(mails).toHaveLength(1)
  const { id } = await db.helpRequest.findFirstOrThrow({ where: { doulaId: doula.id } })
  expect(await Promise.all([closeHelp(db, admin.id, id, now), closeHelp(db, admin.id, id, now)])).toContain(true)
  expect(await db.adminEvent.count({ where: { actorId: admin.id, action: 'help_closed' } })).toBe(1)
})

describe('conservation et suppression', () => {
  it('rien sans durée ; ensuite seulement les vieux messages d\'un accompagnement terminé', async () => {
    const active = await follow(), ended = await follow(), old = new Date('2019-01-01T00:00:00Z')
    await db.enrollment.update({ where: { id: ended.enrollment.id }, data: { endsAt: after(-HOUR) } })
    for (const { thread, mother } of [active, ended]) for (const createdAt of [old, after(-DAY)]) await createMessage({ ...thread, senderId: mother.id, createdAt })
    for (const days of [null, 0, 5, 1.5, 'tout']) expect([await countOldMessages(db, days, now), await purgeMessages(db, days, now)]).toEqual([0, 0])
    expect(await countOldMessages(db, 2000, now)).toBe(1)
    expect(await purgeMessages(db, 2000, now)).toBe(1)
    expect(await db.message.count({ where: { motherId: active.mother.id } })).toBe(2)
    expect(await db.message.findMany({ where: { motherId: ended.mother.id }, select: { createdAt: true } })).toEqual([{ createdAt: after(-DAY) }])
  })

  it('supprimer son compte efface messages, accords et rendez-vous ; la doula apprend que l\'heure est libre', async () => {
    const { mother, doula, enrollment, thread, ask, reply } = await follow()
    await ask('A')
    await reply('B')
    await settleThread(db, thread, now, now)
    await shareOldMessages(db, mother.id, doula, true, now)
    const startsAt = new Date(Date.now() + 5 * DAY)
    await db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula, startsAt, endsAt: new Date(startsAt.getTime() + 90 * MINUTE) } })
    expect(await countUnread(db, mother.id, now)).toBe(1)
    expect(await deleteAccount(db, redis, mother.id)).toMatchObject([{ startsAt, isCall: false, doula: { id: doula } }])
    for (const count of [db.message.count({ where: { motherId: mother.id } }), db.conversation.count({ where: { motherId: mother.id } }), db.messageShare.count({ where: { motherId: mother.id } }), db.appointment.count({ where: { enrollmentId: enrollment.id } })]) expect(await count).toBe(0)
  })
})
