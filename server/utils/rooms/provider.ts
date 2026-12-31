/**
 * Tout ce que l'application demande à un service vidéo. Le reste du code ne connaît que ce fichier : ni LiveKit, ni son nom.
 * Un seul service : `livekit.ts`, sur notre serveur. Fonctionnement : docs/appels-video.md.
 */
export interface Seat {
  /** Nom de la salle, au hasard. */
  room: string
  /** Numéro au hasard de la personne dans cette salle. */
  identity: string
  firstName: string
  isDoula: boolean
}
export interface RoomPerson {
  identity: string
  /** Micro publié : son numéro, et s'il est coupé. Null : aucun micro. */
  mic: { id: string, isMuted: boolean } | null
}
/** `type` : la suite de l'application ne connaît que ces quatre faits. `other` : noté, rien à faire. */
export interface RoomEvent {
  id: string
  type: 'joined' | 'left' | 'failed' | 'closed' | 'other'
  room: string
  identity: string | null
  at: Date
}

/** Enregistre le son d'une salle dans un dossier commun. Le fichier y est en clair, le temps que le worker le chiffre. */
export interface Recorder {
  /** Le dossier, vu par ce serveur. */
  readonly folder: string
  getFileName(id: string): string
  /** Vrai si tout est prêt : service, dossier, lien avec la salle. */
  check(): Promise<boolean>
  /** Commence, et renvoie le numéro du travail. Le son seulement, jamais l'image. */
  start(room: string, id: string): Promise<string>
  /** Déjà fini : rien. */
  stop(job: string): Promise<void>
  read(job: string): Promise<'running' | 'done' | 'failed'>
  /** Les travaux en cours, avec leur salle. */
  list(): Promise<{ id: string, room: string }[]>
}

export interface RoomProvider {
  /** Null : ce site n'a pas de service d'enregistrement. */
  readonly recorder: Recorder | null
  /** Adresse que le navigateur rejoint. */
  readonly publicUrl: string
  /** Vrai sur cette machine : aucun serveur extérieur ne sert à trouver le chemin entre les deux. */
  readonly isLocal: boolean
  /** Ouvre la salle. Déjà ouverte : rien ne change. */
  open(room: string, maxPeople: number): Promise<void>
  /** Une personne, une salle, deux minutes pour entrer, le minimum de droits. */
  makeToken(seat: Seat): Promise<string>
  /** Null : la salle n'existe pas, ou plus. */
  listPeople(room: string): Promise<RoomPerson[] | null>
  /** Fait sortir une personne, et refuse ses anciens jetons. Déjà partie : rien. */
  remove(room: string, identity: string): Promise<void>
  /** Coupe un micro. Il n'existe pas de fonction pour l'allumer : la personne seule le rouvre. */
  mute(room: string, person: RoomPerson): Promise<void>
  /** Fait sortir tout le monde et ferme. Déjà fermée : rien. */
  close(room: string): Promise<void>
  /** Null : signature fausse, trop ancienne, ou texte changé en route. */
  verifyEvent(body: string, signature: string | undefined): Promise<RoomEvent | null>
  /** Le service répond-il ? Lève une erreur sinon. */
  check(): Promise<void>
}

/** Le service vidéo ne répond pas. Sans détail : un message d'erreur peut contenir une adresse. */
export class RoomsDown extends Error {
  readonly code = 'rooms_down'
  constructor() {
    super('Le service vidéo ne répond pas')
    this.name = 'RoomsDown'
  }
}
