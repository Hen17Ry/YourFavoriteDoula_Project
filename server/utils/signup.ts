import type { PrismaClient } from '../../prisma/generated/client'
import { canEnter } from './auth'
import { readLibrary } from './contents/published'
import { getZoneCountry } from './zone-country'

/**
 * Compte gratuit d'une mère. Rien n'est créé avant la confirmation de l'adresse : la demande attend dix minutes dans Redis, puis
 * disparaît. Une doula, un relecteur ou un administrateur ne passe jamais par ici.
 */
/** L'heure gardée que la confirmation réserve. */
export interface HeldCall { holdId: string, doulaId: string, startsAt: string, phone: string | null }
export interface SignupRequest { email: string, firstName: string, timezone: string, terms: string, call?: HeldCall }
const PREFIX = 'new:'

/** Écrit la demande à la place d'un identifiant de compte : le code et le lien suivent le même chemin qu'une connexion. */
export const packSignup = (request: SignupRequest) => PREFIX + JSON.stringify(request)
export const isSignup = (value: string) => value.startsWith(PREFIX)
export const readSignup = (value: string) => JSON.parse(value.slice(PREFIX.length)) as SignupRequest

/** Version des textes acceptés à l'inscription : la charte et la page de confidentialité en ligne. */
export async function readSignupTerms(db: PrismaClient): Promise<string> {
  const { contents } = await readLibrary(db), number = (key: string) => contents.get(key)?.number ?? 0
  return `charte-${number('legal:charte')} confidentialite-${number('legal:confidentialite')}`
}

/**
 * L'adresse vient d'être confirmée : ouvre le compte, ou retrouve celui qui existe depuis. Un appel déjà réservé avec cette adresse
 * rejoint le compte. Null : cette adresse est celle d'un membre de l'équipe qui n'a pas d'accès.
 */
export async function openAccount(db: PrismaClient, value: string, now = new Date()): Promise<{ userId: string, isNew: boolean, isMother: boolean } | null> {
  const { email, firstName, timezone, terms } = readSignup(value)
  return db.$transaction(async (tx) => {
    const { count } = await tx.user.createMany({
      data: [{ email, firstName, role: 'MOTHER', country: getZoneCountry(timezone), timezone, termsVersion: terms, termsAcceptedAt: now }], skipDuplicates: true,
    })
    const user = await tx.user.findUniqueOrThrow({ where: { email }, select: { id: true, role: true, staffStatus: true } })
    if (!canEnter(user)) return null
    if (user.role === 'MOTHER') await tx.discoveryCall.updateMany({ where: { email, userId: null }, data: { userId: user.id } })
    return { userId: user.id, isNew: count === 1, isMother: user.role === 'MOTHER' }
  })
}
