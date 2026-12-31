import { isDoulaRoomPath, isRoomPath } from '../../shared/utils/rooms'

/**
 * En-têtes de sécurité, décrits dans docs/securite.md.
 * `room` : l'adresse du service vidéo, sur la seule page d'appel. Une adresse exacte, en « ws » et en « http » : il commence par les deux.
 * `video` : la zone de diffusion de Bunny, sur les seules pages qui lisent une vidéo.
 * Avec un nonce : politique d'une page HTML. Sans nonce : aucun script autorisé.
 */
export function buildCsp(options: { nonce?: string, dev?: boolean, room?: string, video?: string } = {}): string {
  const { nonce, dev = false, room, video } = options
  const allowed = nonce ? `'nonce-${nonce}'` : ''

  const directives: Record<string, string> = {
    'default-src': '\'none\'',
    'base-uri': '\'none\'',
    'connect-src': ['\'self\'', ...dev ? ['ws:'] : [], ...room ? [room, room.replace(/^ws/, 'http')] : []].join(' '),
    'font-src': '\'self\'',
    'form-action': '\'self\'',
    'frame-ancestors': '\'none\'',
    'img-src': '\'self\' data:',
    'manifest-src': '\'self\'',
    'media-src': ['\'self\'', ...video ? [`https://${video}`] : []].join(' '),
    'object-src': '\'none\'',
    // Sans « strict-dynamic », qui laisserait un script autorisé en insérer d'autres en ligne.
    // En échange, ne jamais servir un fichier envoyé par une utilisatrice depuis ce domaine.
    'script-src': nonce ? `'self' ${allowed}` : '\'none\'',
    // Vite insère les styles sans nonce, en développement seulement.
    'style-src': dev ? '\'self\' \'unsafe-inline\'' : `'self' ${allowed}`.trim(),
    // Le service worker, /sw.js, et lui seul : aucun script ne peut en créer un autre à partir d'un texte.
    'worker-src': '\'self\'',
    // Attributs style="" de Vue. Une balise <style> sans nonce reste bloquée.
    'style-src-attr': '\'unsafe-inline\'',
  }

  return Object.entries(directives).map(([name, value]) => `${name} ${value}`).join('; ')
}

export const securityHeaders: Record<string, string> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), display-capture=(), geolocation=(), microphone=(), payment=(), usb=()',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Ignoré par les navigateurs en HTTP : sans effet sur le développement local.
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}

/** Caméra et micro sur la seule page d'appel, partage d'écran sur celle de la doula. Partout ailleurs, le navigateur refuse sans demander. */
export function getPermissions(path: string): string {
  const base = securityHeaders['Permissions-Policy']!
  if (!isRoomPath(path)) return base
  const open = ['camera', 'microphone', ...isDoulaRoomPath(path) ? ['display-capture'] : []]
  return open.reduce((value, name) => value.replace(`${name}=()`, `${name}=(self)`), base)
}

/** Pages qui lisent une vidéo : le programme, et l'équipe quand elle prépare ou relit. */
export const isVideoPath = (path: string) => /^\/(?:espace|doula|admin|relecture)(?:[/?]|$)/.test(path)

/** Ajoute le nonce aux balises script et style produites par Nuxt. */
export function addNonce(html: string, nonce: string): string {
  return html.replace(/<(script|style)(?=[\s>])/gi, `<$1 nonce="${nonce}"`)
}
