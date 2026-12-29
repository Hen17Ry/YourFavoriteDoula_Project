import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { startProposal } from '../../server/utils/checkout'
import { runSales } from '../../server/utils/installments'
import type { SealedMail } from '../../server/utils/mail'
import { listPaused, pauseJourney, resumeJourney } from '../../server/utils/pause'
import { handleEvent, noteNotification } from '../../server/utils/payment-events'
import type { PaymentProvider } from '../../server/utils/payments/provider'
import { createSimulated, payPage } from '../../server/utils/payments/simulated'
import type { NextCharge } from '../../server/utils/payments/simulated'
import { sendProposal } from '../../server/utils/proposals'
import { deliverSaleNotice } from '../../server/utils/sale-notices'
import { exportSales, listSales, readSale } from '../../server/utils/sales'
import { createCallDoula, createDoneCall, createSoloOffer, db, disconnect, redis } from './factories'

afterAll(disconnect)

const SITE = 'http://localhost:3000', MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
const VERSIONS = { terms: 'vente-2', charter: 'charte-1', card: true }
const now = new Date()
const later = (ms: number, from = now) => new Date(from.getTime() + ms)
const provider = createSimulated(redis, { APP_URL: SITE, AUTH_KEY: Buffer.alloc(32, 9).toString('base64') })
const box = () => {
  const mails: SealedMail[] = []
  return { mails, send: async (mail: SealedMail) => void mails.push(mail) }
}

/** Passe seul (vitest.config.ts) : il fait avancer toutes les échéances de la base, comme `sales.spec.ts`. */
describe('pause et paiements', () => {
  async function buy(options: { next?: NextCharge } = {}) {
    const doula = await createCallDoula(), call = await createDoneCall(doula.id), offer = await createSoloOffer()
    await sendProposal(db, doula.id, { callId: call.id, offerId: offer.id, cohortId: null, installments: 3 }, now)
    const proposal = await db.proposal.findFirstOrThrow({ where: { callId: call.id } })
    const result = await startProposal(db, provider, proposal.id, VERSIONS, SITE, now)
    const page = result.status === 'open' ? result.url.split('#')[1]! : ''
    await payPage(redis, page, options)
    const id = randomUUID()
    await noteNotification(db, { id, type: 'payment.updated', subject: `payment:${page}` }, now)
    await handleEvent(db, provider, id, now)
    const order = await db.order.findFirstOrThrow({ where: { proposalId: proposal.id } })
    return { saleId: proposal.id, orderId: order.id, userId: order.userId! }
  }
  async function live(from: number, to: number, provide = provider) {
    for (let day = from; day <= to; day++) await runSales(db, provide, later(day * DAY + MINUTE))
  }
  const states = async (orderId: string) => (await db.payment.findMany({ where: { orderId }, orderBy: { installmentNumber: 'asc' } })).map(({ status }) => status)
  const count = (orderId: string, kind: 'INSTALLMENT_SOON' | 'REMINDER_ONE' | 'REMINDER_TWO' | 'SUSPENDED') => db.saleNotice.count({ where: { orderId, kind } })

  it('en trois fois : rien pendant deux mois, puis une nouvelle annonce avant tout prélèvement', async () => {
    const { orderId, userId } = await buy()
    await live(27, 29)
    expect(await count(orderId, 'INSTALLMENT_SOON')).toBe(1)
    const soon = await db.saleNotice.findFirstOrThrow({ where: { orderId, kind: 'INSTALLMENT_SOON' } })
    await pauseJourney(db, userId, true, later(29 * DAY + HOUR))
    const { mails, send } = box()
    expect(await deliverSaleNotice(db, soon.id, send, SITE, later(29 * DAY + 2 * HOUR))).toBe('skipped')
    expect(mails).toEqual([])
    await live(30, 90)
    expect(await states(orderId)).toEqual(['PAID', 'PENDING', 'PENDING'])
    expect(await count(orderId, 'INSTALLMENT_SOON')).toBe(1)

    await resumeJourney(db, userId, later(90 * DAY))
    expect(await count(orderId, 'INSTALLMENT_SOON'), 'l\'ancienne annonce ne vaut plus').toBe(0)
    await live(90, 93)
    expect(await states(orderId)).toEqual(['PAID', 'PENDING', 'PENDING'])
    const due = await db.payment.findMany({ where: { orderId, status: 'PENDING' }, orderBy: { installmentNumber: 'asc' } })
    expect(due[0]!.dueAt.getTime()).toBeGreaterThanOrEqual(later(97 * DAY).getTime())
    expect(due[1]!.dueAt.getTime() - due[0]!.dueAt.getTime(), 'le même écart entre les deux').toBeGreaterThanOrEqual(29 * DAY)
    await live(94, 98)
    expect(await count(orderId, 'INSTALLMENT_SOON')).toBe(1)
    expect(await states(orderId)).toEqual(['PAID', 'PAID', 'PENDING'])
  }, 90_000)

  it('en retard : ni rappel, ni suspension ; à la reprise, tout le délai recommence', async () => {
    const { orderId, userId, saleId } = await buy({ next: 'refused' })
    await live(27, 33)
    expect(await states(orderId)).toEqual(['PAID', 'FAILED', 'PENDING'])
    expect(await count(orderId, 'REMINDER_ONE')).toBe(1)
    await pauseJourney(db, userId, true, later(33 * DAY + HOUR))
    await live(34, 60)
    expect([await count(orderId, 'REMINDER_TWO'), await count(orderId, 'SUSPENDED')]).toEqual([0, 0])
    expect((await db.enrollment.findUniqueOrThrow({ where: { orderId } })).status).toBe('ACTIVE')

    // L'administrateur voit « ne pas relancer » ; l'export comptable n'en dit rien
    expect((await readSale(db, saleId))!.isPaused).toBe(true)
    expect(JSON.stringify((await readSale(db, saleId))!.events)).not.toMatch(/pause/i)
    expect((await listSales(db, { state: null, page: 0 })).sales.find(({ id }) => id === saleId)?.isPaused ?? true).toBe(true)
    expect(await exportSales(db, { from: later(-DAY), to: later(DAY) })).not.toMatch(/pause/i)
    expect((await listPaused(db, [userId])).get(userId)).toEqual({ contact: true })

    await resumeJourney(db, userId, later(60 * DAY))
    await live(60, 62)
    expect([await count(orderId, 'REMINDER_ONE'), await count(orderId, 'REMINDER_TWO'), await count(orderId, 'SUSPENDED')]).toEqual([0, 0, 0])
    await live(63, 66)
    expect([await count(orderId, 'REMINDER_ONE'), await count(orderId, 'REMINDER_TWO'), await count(orderId, 'SUSPENDED')]).toEqual([1, 1, 0])
  }, 90_000)

  it.each([['dix heures chaque jour', 1, 10, 56], ['un jour et demi, tous les trois jours', 3, 36, 75]])('des pauses répétées (%s) ne donnent que leur durée : le prélèvement part, et la suspension arrive', async (_, every, hours, end) => {
    const good = await buy(), late = await buy({ next: 'refused' })
    for (let day = 26; day <= end; day++) {
      // Le worker passe entre deux pauses, et ses e-mails partent
      await runSales(db, provider, later(day * DAY + 12 * HOUR))
      await db.saleNotice.updateMany({ where: { orderId: { in: [good.orderId, late.orderId] }, sentAt: null, cancelledAt: null }, data: { sentAt: later(day * DAY + 12 * HOUR) } })
      // Une pause couvre aussi l'heure exacte de l'échéance
      for (const { userId } of day % every ? [] : [good, late]) {
        await pauseJourney(db, userId, true, later(day * DAY + 20 * HOUR))
        await resumeJourney(db, userId, later(day * DAY + (20 + hours) * HOUR))
      }
    }
    expect((await states(good.orderId)).slice(0, 2)).toEqual(['PAID', 'PAID'])
    expect(await states(late.orderId)).toEqual(['PAID', 'FAILED', 'PENDING'])
    expect(await count(late.orderId, 'SUSPENDED')).toBe(1)
    expect((await db.enrollment.findUniqueOrThrow({ where: { orderId: late.orderId } })).status).toBe('SUSPENDED')
  }, 90_000)

  it('une annonce coupée par une pause éclair repart : jamais de prélèvement sans annonce envoyée', async () => {
    const { orderId, userId } = await buy()
    await live(27, 27)
    const [soon] = await db.saleNotice.findMany({ where: { orderId, kind: 'INSTALLMENT_SOON' } })
    expect(soon).toMatchObject({ sentAt: null })
    await pauseJourney(db, userId, true, later(27 * DAY + HOUR))
    await resumeJourney(db, userId, later(27 * DAY + 2 * HOUR))
    await runSales(db, provider, later(27 * DAY + 3 * HOUR))
    const waiting = await db.saleNotice.findMany({ where: { orderId, kind: 'INSTALLMENT_SOON' } })
    expect(waiting).toHaveLength(1)
    expect(waiting[0]).toMatchObject({ cancelledAt: null, sentAt: null })
    await runSales(db, provider, later(29 * DAY + HOUR))
    expect(await states(orderId)).toEqual(['PAID', 'PENDING', 'PENDING'])
    // Les autres tests avancent la même horloge : cette vente n'y prend plus part
    await pauseJourney(db, userId, true, later(29 * DAY + HOUR))
  }, 60_000)

  it('pause entre la préparation d\'un prélèvement et son départ : rien ne part', async () => {
    const { orderId, userId } = await buy()
    await live(27, 29)
    const charged: string[] = []
    const counting: PaymentProvider = { ...provider, chargeInstallment: (charge) => {
      charged.push(charge.reference)
      return provider.chargeInstallment(charge)
    } }
    // La pause est écrite juste après l'essai : le worker relit la vente avant d'appeler le prestataire
    const slow = new Proxy(db, { get: (target, key) => key !== 'paymentAttempt'
      ? Reflect.get(target, key)
      : new Proxy(target.paymentAttempt, { get: (table, name) => name !== 'findUniqueOrThrow'
          ? Reflect.get(table, name)
          : async (args: Parameters<typeof table.findUniqueOrThrow>[0]) => {
            await db.journey.upsert({ where: { userId }, create: { userId, pausedAt: new Date() }, update: {} })
            return table.findUniqueOrThrow(args)
          } }) })
    const attempts = () => db.paymentAttempt.findMany({ where: { payment: { orderId }, kind: 'CHARGE' } })
    await runSales(slow, counting, later(30 * DAY + MINUTE))
    const tried = await attempts()
    expect(tried.map(({ status }) => status)).toEqual(['EXPIRED'])
    expect(await states(orderId)).toEqual(['PAID', 'PENDING', 'PENDING'])
    expect(charged).not.toContain(tried[0]!.id)
  }, 60_000)
})
