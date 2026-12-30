import type { Redis } from 'ioredis'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

interface Limit {
  /** Essais permis avant la première attente. */
  free: number
  /** Première attente ; elle double ensuite à chaque essai, jusqu'à `max`. */
  wait: number
  max: number
  /** Le compteur repart de zéro après ce temps sans essai. */
  window: number
}

export const LIMITS = {
  /** Demandes d'e-mail par adresse IP. Large : un opérateur mobile partage ses adresses. */
  startByIp: { free: 20, wait: MINUTE, max: HOUR, window: HOUR },
  /** Recherches d'un administrateur : une session volée ne liste pas tout le monde. */
  searchByUser: { free: 120, wait: MINUTE, max: HOUR, window: HOUR },
  /** Comptes gratuits demandés par une adresse IP. L'e-mail, lui, a déjà ses propres délais : login-requests.ts. */
  signupByIp: { free: 10, wait: 5 * MINUTE, max: HOUR, window: HOUR },
  /** Codes et liens envoyés par une adresse IP. */
  checkByIp: { free: 60, wait: MINUTE, max: HOUR, window: HOUR },
  /** Double authentification, par compte. Il faut déjà avoir accès à la boîte e-mail pour arriver là. */
  twoFactorByUser: { free: 5, wait: MINUTE, max: HOUR, window: 24 * HOUR },
  /** « Mon compte », par compte : codes envoyés pour vérifier l'identité, puis codes essayés. */
  identityMailByUser: { free: 5, wait: MINUTE, max: HOUR, window: 24 * HOUR },
  identityByUser: { free: 10, wait: MINUTE, max: HOUR, window: 24 * HOUR },
  emailChangeByUser: { free: 5, wait: 5 * MINUTE, max: HOUR, window: 24 * HOUR },
  emailConfirmByUser: { free: 10, wait: MINUTE, max: HOUR, window: 24 * HOUR },
  exportByUser: { free: 5, wait: MINUTE, max: HOUR, window: HOUR },
  deleteByUser: { free: 5, wait: MINUTE, max: HOUR, window: HOUR },
  /** Enregistrements ordinaires : informations, dates, accords, appareils. */
  writeByUser: { free: 60, wait: MINUTE, max: HOUR, window: HOUR },
  /** Brouillons enregistrés tout seuls pendant l'écriture, puis fichiers et morceaux de fichiers envoyés. */
  draftsByUser: { free: 1200, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  filesByUser: { free: 120, wait: MINUTE, max: HOUR, window: HOUR },
  partsByUser: { free: 4000, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  /** Programme : positions gardées toutes les quinze secondes, et adresses de médias demandées. */
  progressByUser: { free: 1200, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  mediaByUser: { free: 300, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  /** Messages écrits ou corrigés, puis conversations rafraîchies toutes les vingt secondes. */
  messageByUser: { free: 40, wait: MINUTE, max: 15 * MINUTE, window: HOUR },
  threadByUser: { free: 1500, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  /** Heures libres lues, puis rendez-vous réservés, déplacés ou annulés. */
  agendaSlotsByUser: { free: 240, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  agendaByUser: { free: 20, wait: 5 * MINUTE, max: HOUR, window: HOUR },
  /** « Mon carnet » : chaque réponse s'enregistre toute seule, puis partages, reports et suppressions. Chaque lecture déchiffre tout. */
  notebookByUser: { free: 1200, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  notebookReadsByUser: { free: 600, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  helpByUser: { free: 5, wait: 5 * MINUTE, max: HOUR, window: HOUR },
  /**
   * Réserver un appel : par adresse IP, puis par e-mail depuis une même adresse IP, sinon un inconnu bloquerait la réservation
   * de quelqu'un d'autre. Un essai compte même si le créneau est pris, sauf pour les appels réellement pris dans la journée.
   */
  callByIp: { free: 10, wait: 10 * MINUTE, max: HOUR, window: HOUR },
  callByEmail: { free: 6, wait: HOUR, max: 24 * HOUR, window: 24 * HOUR },
  bookedByIp: { free: 5, wait: 24 * HOUR, max: 24 * HOUR, window: 24 * HOUR },
  callSlotsByIp: { free: 240, wait: MINUTE, max: 10 * MINUTE, window: HOUR },
  /** Lien personnel d'un appel : liens essayés par une adresse IP, puis déplacements d'un même appel. */
  callLinkByIp: { free: 60, wait: MINUTE, max: HOUR, window: HOUR },
  /** Invitations essayées par une adresse IP, et envoyées par un administrateur. */
  invitationByIp: { free: 20, wait: MINUTE, max: HOUR, window: HOUR },
  inviteByUser: { free: 20, wait: 5 * MINUTE, max: HOUR, window: HOUR },
  /** Lien personnel d'une proposition : liens essayés par une adresse IP, puis paiements ouverts pour une même vente. */
  saleLinkByIp: { free: 240, wait: MINUTE, max: HOUR, window: HOUR },
  saleStarts: { free: 20, wait: 5 * MINUTE, max: HOUR, window: HOUR },
  badNotificationByIp: { free: 20, wait: MINUTE, max: HOUR, window: HOUR },
  callMoves: { free: 6, wait: HOUR, max: 24 * HOUR, window: 24 * HOUR },
} satisfies Record<string, Limit>

// Compter et bloquer en une seule opération : des essais simultanés ne passent pas entre les deux.
const HIT = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local free, wait, max, window = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4])
local blocked = tonumber(redis.call('HGET', KEYS[1], 'until') or '0')
if blocked > now then return blocked - now end
local count = redis.call('HINCRBY', KEYS[1], 'count', 1)
if count >= free then
  redis.call('HSET', KEYS[1], 'until', now + math.min(max, wait * 2 ^ math.min(count - free, 20)))
end
redis.call('PEXPIRE', KEYS[1], window + max)
return 0`

/** Compte un essai. Renvoie 0 s'il est permis, sinon l'attente en millisecondes. */
export async function hitLimit(redis: Redis, name: keyof typeof LIMITS, subject: string): Promise<number> {
  const { free, wait, max, window } = LIMITS[name]
  return Number(await redis.eval(HIT, 1, `limit:${name}:${subject}`, free, wait, max, window))
}

/** Rend un essai compté d'avance, quand rien n'a été fait. */
export async function giveBack(redis: Redis, name: keyof typeof LIMITS, subject: string): Promise<void> {
  await redis.multi().hincrby(`limit:${name}:${subject}`, 'count', -1).hdel(`limit:${name}:${subject}`, 'until').exec()
}

export async function clearLimit(redis: Redis, name: keyof typeof LIMITS, subject: string): Promise<void> {
  await redis.del(`limit:${name}:${subject}`)
}
