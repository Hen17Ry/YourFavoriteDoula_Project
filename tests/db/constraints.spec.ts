import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { at, createCohort, createOffer, createOrder, createEnrollment, createPlan, createVisit, createUser, createWeeklyMessage, db, disconnect } from './factories'

afterAll(disconnect)

const uniqueError = { code: 'P2002' }

describe('comptes', () => {
  it('refuse un e-mail en double', async () => {
    const { email } = await createUser()
    const duplicate = db.user.create({
      data: { email, firstName: 'Test', country: 'FR', timezone: 'Europe/Paris' },
    })
    await expect(duplicate).rejects.toMatchObject(uniqueError)
  })

  it('refuse un e-mail avec des majuscules', async () => {
    const create = db.user.create({
      data: { email: `A${randomUUID()}@example.com`, firstName: 'Test', country: 'FR', timezone: 'Europe/Paris' },
    })
    await expect(create).rejects.toThrow(/users_email_lowercase/)
  })

  it('n\'accepte qu\'un consentement actif par type, et garde l\'historique', async () => {
    const { id: userId } = await createUser()
    const data = { userId, type: 'HEALTH_DATA' as const, textVersion: 'v1', grantedAt: at(0) }
    const first = await db.consent.create({ data })
    await expect(db.consent.create({ data })).rejects.toMatchObject(uniqueError)

    await db.consent.update({ where: { id: first.id }, data: { withdrawnAt: at(1) } })
    await db.consent.create({ data: { ...data, grantedAt: at(2) } })
    expect(await db.consent.count({ where: { userId } })).toBe(2)
  })

  it('n\'accepte qu\'un parcours par mère', async () => {
    const { id: userId } = await createUser()
    await db.journey.create({ data: { userId } })
    await expect(db.journey.create({ data: { userId } })).rejects.toMatchObject(uniqueError)
  })

  it('un plan par sorte, et aucun partage par défaut', async () => {
    const { mother, doula, enrollment } = await createEnrollment()
    const plan = await createPlan(mother.id), visit = await createVisit(mother.id)
    expect(await db.notebookShare.count({ where: { motherId: mother.id } })).toBe(0)
    await expect(createPlan(mother.id)).rejects.toMatchObject(uniqueError)
    // Un partage vise un seul élément, et une seule fois à la fois
    const share = { motherId: mother.id, doulaId: doula.id, enrollmentId: enrollment.id, grantedAt: at(0) }
    await expect(db.notebookShare.create({ data: share })).rejects.toThrow()
    await expect(db.notebookShare.create({ data: { ...share, planId: plan.id, visitId: visit.id } })).rejects.toThrow()
    await db.notebookShare.create({ data: { ...share, planId: plan.id } })
    await expect(db.notebookShare.create({ data: { ...share, planId: plan.id } })).rejects.toMatchObject(uniqueError)
  })
})

describe('vente', () => {
  it('refuse un message du prestataire en double', async () => {
    const data = { id: `evt_${randomUUID()}`, type: 'checkout.session.completed' }
    await db.providerEvent.create({ data })
    await expect(db.providerEvent.create({ data })).rejects.toMatchObject(uniqueError)
  })

  it('refuse les montants négatifs', async () => {
    const offer = db.offer.create({ data: { slug: randomUUID(), type: 'GROUP', priceCents: -1 } })
    await expect(offer).rejects.toThrow(/offers_price_not_negative/)

    const order = await createOrder()
    const update = db.order.update({ where: { id: order.id }, data: { totalCents: -1 } })
    await expect(update).rejects.toThrow(/orders_total_not_negative/)

    const payment = db.payment.create({
      data: { orderId: order.id, amountCents: -1, currency: 'EUR', dueAt: at(0) },
    })
    await expect(payment).rejects.toThrow(/payments_amount_positive/)

    const paid = await db.payment.create({
      data: { orderId: order.id, amountCents: 49000, currency: 'EUR', dueAt: at(0), status: 'PAID', paidAt: at(0) },
    })
    const refund = db.refund.create({ data: { paymentId: paid.id, requestId: randomUUID(), amountCents: -1, currency: 'EUR' } })
    await expect(refund).rejects.toThrow(/refunds_amount_positive/)
  })

  it('refuse un paiement en deux fois', async () => {
    const order = await createOrder()
    const update = db.order.update({ where: { id: order.id }, data: { installmentCount: 2 } })
    await expect(update).rejects.toThrow(/orders_installment_count_allowed/)
  })

  it('limite les échéances de 1 à 3, sans doublon', async () => {
    const { id: orderId } = await createOrder()
    const line = (installmentNumber: number, amountCents = 100) => ({ orderId, installmentNumber, amountCents, currency: 'EUR', dueAt: at(0) })
    const pay = (installmentNumber: number) => db.payment.create({ data: line(installmentNumber) })

    // Un total faux, ou une échéance en moins, est refusé à la fin de la transaction
    await db.order.update({ where: { id: orderId }, data: { installmentCount: 3 } })
    await expect(db.payment.createMany({ data: [line(1, 24500), line(3, 24500)] })).rejects.toThrow(/order_total_mismatch/)
    await expect(db.payment.createMany({ data: [line(1), line(2), line(3)] })).rejects.toThrow(/order_total_mismatch/)
    await db.payment.createMany({ data: [line(1, 16334), line(2, 16333), line(3, 16333)] })
    await expect(pay(1)).rejects.toMatchObject(uniqueError)
    await expect(pay(0)).rejects.toThrow(/payments_installment_number_range/)
    await expect(pay(4)).rejects.toThrow(/payments_installment_number_range/)
  })

  it('exige une date pour un paiement encaissé', async () => {
    const { id: orderId } = await createOrder()
    const create = db.payment.create({
      data: { orderId, amountCents: 100, currency: 'EUR', dueAt: at(0), status: 'PAID' },
    })
    await expect(create).rejects.toThrow(/payments_paid_has_date/)
  })

  it('refuse un groupe sans place ou qui finit avant de commencer', async () => {
    const { id } = await createCohort()
    const noSeat = db.cohort.update({ where: { id }, data: { capacity: 0 } })
    await expect(noSeat).rejects.toThrow(/cohorts_capacity_positive/)

    const wrongDates = db.cohort.update({ where: { id }, data: { endsAt: at(-1) } })
    await expect(wrongDates).rejects.toThrow(/cohorts_end_after_start/)
  })

  it('refuse une double inscription au même groupe ou pour la même commande', async () => {
    const { id: userId } = await createUser()
    const other = await createUser()
    const cohort = await createCohort()
    const order = await createOrder(userId)
    const data = {
      userId, offerId: cohort.offerId, cohortId: cohort.id, doulaId: cohort.doulaId, orderId: order.id, startsAt: at(0), endsAt: at(1),
    }
    await db.enrollment.create({ data })

    await expect(db.enrollment.create({ data: { ...data, orderId: null } })).rejects.toMatchObject(uniqueError)
    await expect(db.enrollment.create({ data: { ...data, userId: other.id } })).rejects.toMatchObject(uniqueError)
  })

  it('donne 12 mois d\'accès par défaut', async () => {
    expect((await createOffer()).accessMonths).toBe(12)
  })
})

describe('contenus de santé', () => {
  const health = { locale: 'FR' as const, body: 'À VALIDER' }
  const review = { reviewerName: 'Relectrice Test', reviewedAt: at(0) }

  const createModule = (data: { publishedAt?: Date, reviewerName?: string, reviewedAt?: Date, isHealthContent?: boolean, body?: string, weeklyAction?: string, captions?: string, videoAssetId?: string }) =>
    db.module.create({
      data: {
        slug: randomUUID(),
        position: Math.floor(Math.random() * 1_000_000_000) + 100,
        translations: { create: { ...health, body: 'Texte', title: 'Test', summary: 'Test', ...data } },
      },
      include: { translations: true },
    })

  it('accepte un brouillon, considéré comme contenu de santé par défaut', async () => {
    const draft = await createModule({})
    expect(draft.translations[0]?.isHealthContent).toBe(true)
  })

  it('refuse la publication sans nom, avec un nom vide ou sans date de relecture', async () => {
    const publishedAt = at(1)
    const rule = /module_translations_health_review/
    await expect(createModule({ publishedAt })).rejects.toThrow(rule)
    await expect(createModule({ publishedAt, reviewedAt: at(0) })).rejects.toThrow(rule)
    await expect(createModule({ publishedAt, reviewedAt: at(0), reviewerName: '  ' })).rejects.toThrow(rule)
    await expect(createModule({ publishedAt, reviewerName: 'Relectrice Test' })).rejects.toThrow(rule)
  })

  it('accepte la publication relue, ou sans relecture hors santé', async () => {
    await createModule({ publishedAt: at(1), ...review })
    await createModule({ publishedAt: at(1), isHealthContent: false })
  })

  it('refuse de publier un texte provisoire, même avec un nom et une date', async () => {
    for (const text of [{ body: 'À VALIDER' }, { body: 'Texte. À compléter.' }, { weeklyAction: 'à valider' }, { captions: 'À RELIRE' }]) {
      await expect(createModule({ publishedAt: at(1), ...review, ...text })).rejects.toThrow(/module_translations_no_draft_text/)
    }
  })

  it('refuse une adresse ou un chemin à la place d\'un numéro de média', async () => {
    for (const id of ['https://exemple.fr/v.mp4', '../secret', 'a b', '']) await expect(createModule({ videoAssetId: id })).rejects.toThrow(/module_translations_asset_ids/)
  })

  it('applique la même règle aux messages de la semaine', async () => {
    const message = await createWeeklyMessage(1)
    const translation = db.weeklyMessageTranslation.create({
      data: { ...health, weeklyMessageId: message.id, title: 'Test', publishedAt: at(1) },
    })
    await expect(translation).rejects.toThrow(/weekly_message_translations_health_review/)
  })
})

describe('messages de la semaine', () => {
  it('n\'envoie le même message qu\'une fois, même par un autre canal', async () => {
    const { id: userId } = await createUser()
    const { id: weeklyMessageId } = await createWeeklyMessage(2)
    await db.weeklyMessageDelivery.create({ data: { userId, weeklyMessageId, channel: 'EMAIL' } })

    const again = db.weeklyMessageDelivery.create({ data: { userId, weeklyMessageId, channel: 'WEB_PUSH' } })
    await expect(again).rejects.toMatchObject(uniqueError)
  })

  it('refuse une semaine hors de la période', async () => {
    const create = db.weeklyMessage.create({ data: { stage: 'POSTPARTUM', week: 14 } })
    await expect(create).rejects.toThrow(/weekly_messages_week_range/)
  })
})
