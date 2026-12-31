import { Prisma } from '../../prisma/generated/client'
import type { ConsentType, PrismaClient } from '../../prisma/generated/client'
import { moveCallsToEmail } from './call-notices'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'

type Tx = Prisma.TransactionClient

/** Une seule écriture à la fois par compte : une date ne peut pas s'enregistrer pendant un retrait d'accord. */
export const lockUser = (tx: Tx, userId: string) => tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`

export const activeConsent = (tx: Tx, userId: string, type: ConsentType) =>
  tx.consent.findFirst({ where: { userId, type, withdrawnAt: null }, select: { grantedAt: true } })

export const grantConsent = (tx: Tx, userId: string, type: ConsentType) =>
  tx.consent.create({ data: { userId, type, textVersion: CONSENT_VERSIONS[type], grantedAt: new Date() } })

/** L'ancienne ligne reste, avec sa date de retrait : l'historique est conservé. */
export const withdrawConsent = (tx: Tx, userId: string, type: ConsentType) =>
  tx.consent.updateMany({ where: { userId, type, withdrawnAt: null }, data: { withdrawnAt: new Date() } })

const toDay = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null
const fromDay = (day: string | null) => day ? new Date(`${day}T00:00:00Z`) : null

export async function readJourney(db: PrismaClient, userId: string) {
  const consent = await activeConsent(db, userId, 'HEALTH_DATA')
  const journey = consent && await db.journey.findUnique({ where: { userId }, select: { dueDate: true, birthDate: true } })
  return { consent: Boolean(consent), dueDate: toDay(journey?.dueDate), birthDate: toDay(journey?.birthDate) }
}

/** Renvoie false, sans rien enregistrer, s'il manque l'accord pour les données de santé. */
export function saveJourney(db: PrismaClient, userId: string, dates: { dueDate: string | null, birthDate: string | null }, accepts: boolean, wantsWeekly = true): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockUser(tx, userId)
    if (!await activeConsent(tx, userId, 'HEALTH_DATA')) {
      if (!accepts) return false
      await grantConsent(tx, userId, 'HEALTH_DATA')
      // Son choix, fait juste sous l'accord. « Oui » garde le jour, l'heure et la notification déjà choisis.
      const known = await tx.messagePreference.findUnique({ where: { userId }, select: { choice: true } })
      if (!known) await tx.messagePreference.create({ data: { userId, choice: wantsWeekly ? 'EMAIL' : 'NONE' } })
      else if ((known.choice !== 'NONE') !== wantsWeekly) await tx.messagePreference.update({ where: { userId }, data: { choice: wantsWeekly ? 'EMAIL' : 'NONE' } })
    }
    const data = { dueDate: fromDay(dates.dueDate), birthDate: fromDay(dates.birthDate) }
    await tx.journey.upsert({ where: { userId }, create: { userId, ...data }, update: data })
    return true
  })
}

/**
 * Retire l'accord et efface les dates. Les envois hebdomadaires partent aussi : leur numéro de semaine
 * permettrait de retrouver la date. Une pause reste en place, pour ne jamais relancer des messages.
 */
export async function withdrawHealthConsent(db: PrismaClient, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockUser(tx, userId)
    await withdrawConsent(tx, userId, 'HEALTH_DATA')
    await tx.journey.updateMany({ where: { userId }, data: { dueDate: null, birthDate: null } })
    await tx.weeklyMessageDelivery.deleteMany({ where: { userId } })
  })
}

export const readMarketing = async (db: PrismaClient, userId: string) => Boolean(await activeConsent(db, userId, 'MARKETING'))

export async function saveMarketing(db: PrismaClient, userId: string, accepts: boolean): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockUser(tx, userId)
    if (!accepts) await withdrawConsent(tx, userId, 'MARKETING')
    else if (!await activeConsent(tx, userId, 'MARKETING')) await grantConsent(tx, userId, 'MARKETING')
  })
}

/** Change l'adresse. Renvoie false si elle appartient déjà à un compte. */
export async function changeEmail(db: PrismaClient, userId: string, email: string): Promise<boolean> {
  try {
    await db.$transaction(async (tx) => {
      const { email: previous } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
      // Un appel pris sans compte n'est relié que par l'ancienne adresse : il doit suivre, pour l'export et la suppression.
      await tx.discoveryCall.updateMany({ where: { email: previous, userId: null }, data: { userId } })
      // Les prochains messages partent vers la nouvelle adresse.
      await moveCallsToEmail(tx, userId, previous, email)
      await tx.user.update({ where: { id: userId }, data: { email } })
      // Les refus parlaient de l'ancienne adresse
      await tx.mailRefusal.deleteMany({ where: { userId } })
    })
    return true
  }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false
    throw error
  }
}
