/** 100 Ko : largement assez pour un formulaire ou un message. */
export const MAX_BODY_BYTES = 100 * 1024

/**
 * Renvoie le code d'erreur à répondre, ou null si la taille est acceptée.
 * Une taille non annoncée est refusée, sinon la limite serait contournable.
 */
export function checkBodySize(headers: {
  contentLength?: string
  transferEncoding?: string
}): 411 | 413 | null {
  if (headers.transferEncoding) return 411
  return Number(headers.contentLength ?? 0) > MAX_BODY_BYTES ? 413 : null
}
