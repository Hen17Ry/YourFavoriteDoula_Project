export type Role = 'MOTHER' | 'DOULA' | 'ADMIN' | 'REVIEWER'
export type Stage = 'setup' | 'verify' | 'full'

const HOMES = { MOTHER: '/espace', DOULA: '/doula', ADMIN: '/admin', REVIEWER: '/relecture' } as const
export const getHomePath = (role: Role) => HOMES[role]

/**
 * Page à ouvrir après la connexion. Seules les adresses de son propre espace sont acceptées, en lettres
 * simples : une adresse extérieure, même déguisée, ramène à l'accueil.
 */
export function getReturnPath(value: unknown, role: Role): string {
  const home = getHomePath(role)
  if (typeof value !== 'string' || value.length > 200) return home
  return new RegExp(`^${home}(?:/[a-z0-9-]+)*$`).test(value) ? value : home
}

/** Prochaine étape d'une connexion. */
export function getNextPath(stage: Stage, role: Role, returnTo?: unknown): string {
  const target = getReturnPath(returnTo, role)
  if (stage === 'full') return target
  const step = stage === 'setup' ? '/connexion/activation' : '/connexion/verification'
  return target === getHomePath(role) ? step : `${step}?retour=${encodeURIComponent(target)}`
}
