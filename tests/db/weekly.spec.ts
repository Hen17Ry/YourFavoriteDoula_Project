import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { saveJourney, withdrawHealthConsent } from '../../server/utils/account'
import type { SealedMail } from '../../server/utils/mail'
import { pauseJourney, resumeJourney } from '../../server/utils/pause'
import { deliverWeekly, findDueWeekly, readWeekly, saveWeeklyChoice, stopWeekly } from '../../server/utils/weekly'
import { createUser, db, disconnect, giveProgram } from './factories'

afterAll(disconnect)

const SITE = 'https://site.example', MINUTE = 60_000, DAY = 86_400_000
/** Mardi 2 février 2027, 9 h 10 à Paris. */
const tuesday = new Date('2027-02-02T08:10:00Z')
const after = (ms: number, from = tuesday) => new Date(from.getTime() + ms)
const day = (days: number) => after(days * DAY).toISOString().slice(0, 10)

/** Les textes de ce fichier : relus, sauf une semaine, gardée non relue exprès. */
const DRAFT_WEEK: number = 11
async function ensureMessages() {
  for (const [stage, from, to] of [['PREGNANCY', 20, 40], ['POSTPARTUM', 0, 13]] as const) for (let week: number = from; week <= to; week++) {
    const message = await db.weeklyMessage.upsert({ where: { stage_week: { stage, week } }, update: {}, create: { stage, week } })
    const isDraft = stage === 'POSTPARTUM' && week === DRAFT_WEEK
    const text = { title: `Idée ${stage} ${week}`, body: 'Une phrase.\nUne autre.', action: isDraft ? 'À VALIDER' : 'Un petit geste.', link: '/espace/messages', ...isDraft ? {} : { reviewerName: 'Relecture du test', reviewedAt: after(-90 * DAY), publishedAt: after(-90 * DAY) } }
    await db.weeklyMessageTranslation.upsert({ where: { weeklyMessageId_locale: { weeklyMessageId: message.id, locale: 'FR' } }, update: text, create: { weeklyMessageId: message.id, locale: 'FR', ...text } })
  }
}
let ready: Promise<void> | undefined
async function mother(dates: { dueDate?: string, birthDate?: string } | null = { dueDate: day(70) }, zone = 'Europe/Paris') {
  await (ready ??= ensureMessages())
  const user = await createUser()
  await db.user.update({ where: { id: user.id }, data: { timezone: zone } })
  await giveProgram(user.id, { startsAt: after(-300 * DAY), endsAt: after(500 * DAY) })
  if (dates) await saveJourney(db, user.id, { dueDate: dates.dueDate ?? null, birthDate: dates.birthDate ?? null }, true)
  const mails: SealedMail[] = []
  const run = (time: Date, send?: (mail: SealedMail) => Promise<void>, push = async () => false) => deliverWeekly(db, user.id, { mail: send ?? (async mail => void mails.push(mail)), push }, SITE, time)
  return { user, mails, run }
}

/** Le dernier message envoyé, tel que son accueil le montre. */
async function sentTitle(userId: string) {
  const { weeklyMessage } = await db.weeklyMessageDelivery.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { weeklyMessage: { select: { translations: true } } } })
  return JSON.stringify(weeklyMessage)
}

describe('le message de la semaine', () => {
  it('un seul par semaine, lié à son étape, même avec plusieurs processus', async () => {
    const { user, mails, run } = await mother()
    expect((await findDueWeekly(db, tuesday))).toContain(user.id)
    const results = await Promise.all(Array.from({ length: 5 }, () => run(tuesday)))
    expect(results.filter(result => result === 'sent')).toHaveLength(1)
    expect(mails).toHaveLength(1)
    // L'étape se lit dans son espace, jamais dans l'e-mail
    expect(JSON.stringify(mails)).not.toMatch(/Idée|PREGNANCY/)
    expect(await sentTitle(user.id)).toContain('Idée PREGNANCY 30')
    expect(await findDueWeekly(db, after(5 * MINUTE))).not.toContain(user.id)
    expect(await run(after(7 * DAY))).toBe('sent')
    expect(mails).toHaveLength(2)
    expect(await sentTitle(user.id)).toContain('Idée PREGNANCY 31')
  })

  it('objet et aperçu neutres, désinscription standard, lien « Ma situation a changé »', async () => {
    const { mails, run } = await mother()
    await run(tuesday)
    const { subject, html, text, headers } = mails[0]!
    expect(subject).toBe('Votre message de la semaine')
    const preview = html.match(/<div style="display:none[^>]*>([^&]*)/)![1]!
    expect(`${subject} ${preview}`).not.toMatch(/grossesse|bébé|naissance|enceinte|semaine \d/i)
    expect(headers!['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(headers!['List-Unsubscribe']).toMatch(/^<https:\/\/site\.example\/api\/messages\/unsubscribe\?jeton=[\w-]{43}>$/)
    expect(text).toMatch(/https:\/\/site\.example\/arret-messages#[\w-]{43}/)
    expect(text).toContain('/espace/pause')
  })

  it('sans accord, sans date, accord retiré, ou sans accès : rien', async () => {
    const none = await mother(null)
    await saveWeeklyChoice(db, none.user.id, { choice: 'EMAIL', weekday: 2, moment: 'MORNING' })
    expect(await none.run(tuesday)).toBe('skipped')
    expect(await readWeekly(db, none.user.id, SITE, tuesday)).toEqual({ state: 'date' })
    const empty = await mother({})
    expect(await empty.run(tuesday)).toBe('skipped')
    const gone = await mother()
    await withdrawHealthConsent(db, gone.user.id)
    expect(await gone.run(tuesday)).toBe('skipped')
    const ended = await mother()
    await db.enrollment.updateMany({ where: { userId: ended.user.id }, data: { status: 'ENDED' } })
    expect(await ended.run(tuesday)).toBe('skipped')
  })

  it('date prévue passée : une seule invitation, sans félicitation, puis plus rien', async () => {
    const { mails, run, user } = await mother({ dueDate: day(-3) })
    expect(await run(tuesday)).toBe('sent')
    expect(mails[0]!.text).toContain('Les messages de la semaine s’arrêtent ici.')
    expect(mails[0]!.text).not.toMatch(/félicit|bébé|naissance|né\b|date/i)
    for (const week of [1, 2, 3, 10]) expect(await run(after(week * 7 * DAY))).toBe('skipped')
    expect(await db.weeklyMessageDelivery.count({ where: { userId: user.id } })).toBe(1)
  })

  it('après la naissance : jusqu\'aux trois mois, et rien au-delà', async () => {
    const { user, run } = await mother({ dueDate: day(-20), birthDate: day(-14) })
    await run(tuesday)
    expect(await sentTitle(user.id)).toContain('Idée POSTPARTUM 2')
    const old = await mother({ birthDate: day(-92) })
    expect(await old.run(tuesday)).toBe('skipped')
  })

  it('corriger une date : ni rattrapage, ni second message la même semaine', async () => {
    const { user, mails, run } = await mother()
    await run(tuesday)
    await saveJourney(db, user.id, { dueDate: day(28), birthDate: null }, false)
    await saveWeeklyChoice(db, user.id, { choice: 'EMAIL', weekday: 4, moment: 'MORNING' })
    expect(await run(after(2 * DAY))).toBe('skipped')
    // Même le lundi suivant, moins de cinq jours après
    await saveWeeklyChoice(db, user.id, { choice: 'EMAIL', weekday: 7, moment: 'MORNING' })
    expect(await run(after(5 * DAY))).toBe('skipped')
    expect(mails).toHaveLength(1)
  })

  it('jamais la nuit, jamais en retard : hors de ses deux heures, le message est perdu', async () => {
    const { user, run } = await mother()
    for (const time of ['2027-02-02T07:59:00Z', '2027-02-02T10:00:00Z', '2027-02-02T22:30:00Z', '2027-02-03T08:10:00Z']) {
      expect(await findDueWeekly(db, new Date(time)), time).not.toContain(user.id)
      expect(await run(new Date(time)), time).toBe('skipped')
    }
  })

  it('changement d\'heure et de fuseau : c\'est toujours l\'horloge de la mère', async () => {
    const paris = await mother({ dueDate: day(100) })
    // Le dimanche 28 mars, Paris avance d'une heure : le mardi suivant, 9 h y est 7 h en temps universel
    expect(await paris.run(new Date('2027-03-30T06:59:00Z'))).toBe('skipped')
    expect(await paris.run(new Date('2027-03-30T07:01:00Z'))).toBe('sent')
    const quebec = await mother({ dueDate: day(70) }, 'America/Toronto')
    expect(await quebec.run(tuesday)).toBe('skipped')
    expect(await quebec.run(new Date('2027-02-02T14:05:00Z'))).toBe('sent')
    // Elle voyage le jour même : pas un second message à 9 h ailleurs
    await db.user.update({ where: { id: quebec.user.id }, data: { timezone: 'America/Vancouver' } })
    expect(await quebec.run(new Date('2027-02-02T17:05:00Z'))).toBe('skipped')
  })

  it('texte non relu : il ne part pas sur un vrai site', async () => {
    const { run, user } = await mother({ birthDate: day(-7 * DRAFT_WEEK) })
    expect(await run(tuesday)).toBe('skipped')
    const mails: SealedMail[] = []
    expect(await deliverWeekly(db, user.id, { mail: async mail => void mails.push(mail), push: async () => false }, 'http://localhost:3000', tuesday)).toBe('sent')
  })

  it('panne : un refus sûr se retente dans la même fenêtre, un doute jamais', async () => {
    const sure = await mother(), error = (data: object) => async () => {
      throw Object.assign(new Error('panne'), data)
    }
    await expect(sure.run(tuesday, error({ syscall: 'connect' }))).rejects.toThrow('Envoi impossible')
    expect(await sure.run(after(5 * MINUTE))).toBe('sent')
    const doubt = await mother()
    expect(await doubt.run(tuesday, error({ code: 'ETIMEDOUT' }))).toBe('skipped')
    expect(await doubt.run(after(5 * MINUTE))).toBe('skipped')
    expect(doubt.mails).toEqual([])
    // Trois semaines d'arrêt : un message, pas trois
    const back = await mother()
    expect(await back.run(after(21 * DAY))).toBe('sent')
    expect(await back.run(after(21 * DAY + MINUTE))).toBe('skipped')
  })

  it('pause pendant l\'envoi, puis reprise deux mois après : aucun message manqué ne revient', async () => {
    const { user, mails, run } = await mother()
    await db.pushSubscription.create({ data: { userId: user.id, endpoint: `https://fcm.googleapis.com/${randomUUID()}`, sessionId: 'x' } })
    await pauseJourney(db, user.id, true, tuesday)
    expect(await run(after(MINUTE))).toBe('skipped')
    expect(await db.pushSubscription.count({ where: { userId: user.id } })).toBe(0)
    await resumeJourney(db, user.id, after(60 * DAY))
    for (let week = 9; week < 12; week++) expect(await run(after(week * 7 * DAY))).toBe('skipped')
    expect(mails).toEqual([])
  })

  it('pause entre la réservation et le départ : la notification et l\'e-mail s\'arrêtent', async () => {
    const { user, mails, run } = await mother()
    await saveWeeklyChoice(db, user.id, { choice: 'WEB_PUSH', weekday: 2, moment: 'MORNING' })
    // La notification échoue, et la pause arrive avant l'e-mail de secours
    expect(await run(tuesday, undefined, async () => {
      await pauseJourney(db, user.id, true, tuesday)
      return false
    })).toBe('skipped')
    expect(mails).toEqual([])
  })

  it('notification reçue : pas d\'e-mail ; aucun appareil : l\'e-mail prend le relais', async () => {
    for (const isReceived of [true, false]) {
      const { user, mails, run } = await mother()
      await saveWeeklyChoice(db, user.id, { choice: 'WEB_PUSH', weekday: 2, moment: 'MORNING' })
      expect(await run(tuesday, undefined, async () => isReceived)).toBe('sent')
      expect(mails).toHaveLength(isReceived ? 0 : 1)
    }
  })

  it('arrêt depuis l\'e-mail : seul son jeton l\'arrête, et l\'accord redonné ne le remet pas', async () => {
    const { user, mails, run } = await mother(), other = await mother()
    await run(tuesday)
    await stopWeekly(db, 'x'.repeat(43))
    const choice = (id: string) => db.messagePreference.findUniqueOrThrow({ where: { userId: id } }).then(row => row.choice)
    expect(await choice(user.id)).toBe('EMAIL')
    await stopWeekly(db, mails[0]!.text.match(/arret-messages#([\w-]{43})/)![1]!)
    expect([await choice(user.id), await choice(other.user.id)]).toEqual(['NONE', 'EMAIL'])
    await withdrawHealthConsent(db, user.id)
    await saveJourney(db, user.id, { dueDate: day(70), birthDate: null }, true, false)
    expect(await choice(user.id)).toBe('NONE')
    expect(await run(after(7 * DAY))).toBe('skipped')
  })
})
