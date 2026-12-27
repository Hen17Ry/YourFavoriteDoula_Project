import { PART_SIZE } from '../../shared/utils/content-fields'

/** 100 Ko : largement assez pour un formulaire ou un message. */
export const MAX_BODY_BYTES = 100 * 1024
/** Un morceau de fichier, sur cette route exacte et nulle part ailleurs. */
export const PART_ROUTE = 'PUT /api/files/part'

/**
 * Renvoie le code d'erreur à répondre, ou null si la taille est acceptée.
 * Une taille non annoncée est refusée, sinon la limite serait contournable.
 */
export function checkBodySize(headers: {
  contentLength?: string
  transferEncoding?: string
}, route = ''): 411 | 413 | null {
  if (headers.transferEncoding) return 411
  return Number(headers.contentLength ?? 0) > (route === PART_ROUTE ? PART_SIZE : MAX_BODY_BYTES) ? 413 : null
}
