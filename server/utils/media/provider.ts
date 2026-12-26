import type { MediaSource } from '../../../shared/utils/program'

/**
 * Tout ce que l'application demande à un service de vidéos. Le reste du code ne connaît que ce fichier.
 *
 * Avec Bunny Stream (étape 13), comparé à Mux dans docs/comparaison-video.md : `getSources` signe des adresses MP4 de
 * la zone de diffusion, avec `token_path` limité à la vidéo. La CSP demande alors un seul domaine exact dans « media-src ».
 */
export type MediaKind = 'video' | 'audio' | 'sheet'

export interface MediaRequest {
  /** La personne qui lit : l'adresse ne marche pour personne d'autre. */
  userId: string
  module: string
  kind: MediaKind
  assetId: string
}

export interface MediaAccess {
  sources: MediaSource[]
  /** Après ce moment, les adresses ne marchent plus. */
  expiresAt: Date
}

export interface MediaProvider {
  readonly name: string
  /** Null : ce média n'existe pas chez le fournisseur. */
  getSources(request: MediaRequest, now?: Date): Promise<MediaAccess | null>
}

export const MEDIA_TTL = 10 * 60_000
