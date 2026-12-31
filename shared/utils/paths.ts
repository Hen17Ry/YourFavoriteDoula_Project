export type Role = 'MOTHER' | 'DOULA' | 'ADMIN' | 'REVIEWER'
export type Stage = 'setup' | 'verify' | 'full'

const HOMES = { MOTHER: '/espace', DOULA: '/doula', ADMIN: '/admin', REVIEWER: '/relecture' } as const
export const getHomePath = (role: Role) => HOMES[role]

/**
 * Les pages où une connexion peut ramener : une liste fermée, comparée aux vraies pages par tests/unit/requests.spec.ts. « :id » : un seul
 * morceau, en lettres simples. Une nouvelle page privée s'ajoute ici.
 */
export const RETURN_PAGES: Record<Role, string[]> = {
  MOTHER: ['', '/achats', '/aide', '/appel/:id', '/carnet', '/carnet/apres', '/carnet/naissance', '/compte', '/feuille/:id', '/messages', '/pause', '/programme', '/programme/:id', '/rendez-vous', '/rendez-vous/appel', '/rendez-vous/medicaux', '/rendez-vous/medicaux/:id'],
  DOULA: ['', '/agenda', '/agenda/appels', '/agenda/horaires', '/aide', '/appel/:id', '/carnet/:id', '/compte', '/groupes', '/groupes/:id', '/installation', '/mamans', '/mamans/:id', '/messages', '/messages/:id', '/messages/reponses', '/profil', '/profil/apercu', '/programme', '/programme/:id'],
  ADMIN: ['', '/aide', '/appels', '/avis', '/compte', '/contenus', '/contenus/:id', '/contenus/:id/apercu', '/doulas', '/doulas/:id', '/doulas/:id/arret', '/doulas/relecteurs', '/emails', '/groupes', '/journal', '/mamans', '/offres', '/programme', '/programme/:id', '/publication', '/recherche', '/reglages', '/service', '/ventes', '/ventes/:id'],
  REVIEWER: ['', '/:id', '/:id/apercu', '/aide', '/compte'],
}
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
/** Ce qu'un lien d'e-mail peut demander en plus. Chaque action ouvre un formulaire : rien ne change avant une confirmation. */
const RETURN_ACTIONS: Record<Role, string[]> = {
  MOTHER: ['/rendez-vous/appel\\?action=(?:deplacer|annuler)', `/rendez-vous\\?(?:deplacer|annuler)=${UUID}`, `/achats\\?carte=${UUID}`],
  DOULA: [`/agenda\\?(?:deplacer|annuler)=${UUID}`, `/agenda/appels\\?appel=${UUID}`],
  ADMIN: ['/ventes\\?etat=todo'],
  REVIEWER: [],
}
const RETURNS = Object.fromEntries(Object.entries(HOMES).map(([role, home]) => [role, new RegExp(
  `^${home}(?:${[...RETURN_PAGES[role as Role].map(page => page.replaceAll(':id', '[a-z0-9-]{1,80}')), ...RETURN_ACTIONS[role as Role]].join('|')})$`)])) as Record<Role, RegExp>

/** Page à ouvrir après la connexion. Tout ce qui n'est pas dans la liste, adresse extérieure comprise, ramène à l'accueil. */
export function getReturnPath(value: unknown, role: Role): string {
  return typeof value === 'string' && value.length <= 200 && RETURNS[role].test(value) ? value : getHomePath(role)
}

/** L'adresse à garder pendant la connexion : avec son action si elle est dans la liste, sinon la page seule. */
export const keepReturn = ({ path, fullPath }: { path: string, fullPath: string }) => Object.values(RETURNS).some(pattern => pattern.test(fullPath)) ? fullPath : path

/** Prochaine étape d'une connexion. */
export function getNextPath(stage: Stage, role: Role, returnTo?: unknown): string {
  const target = getReturnPath(returnTo, role)
  if (stage === 'full') return target
  const step = stage === 'setup' ? '/connexion/activation' : '/connexion/verification'
  return target === getHomePath(role) ? step : `${step}?retour=${encodeURIComponent(target)}`
}
