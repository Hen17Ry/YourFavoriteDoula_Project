/**
 * En-têtes de sécurité, décrits dans docs/securite.md.
 * Avec un nonce : politique d'une page HTML. Sans nonce : aucun script autorisé.
 */
export function buildCsp(options: { nonce?: string, dev?: boolean } = {}): string {
  const { nonce, dev = false } = options
  const allowed = nonce ? `'nonce-${nonce}'` : ''

  const directives: Record<string, string> = {
    'default-src': '\'none\'',
    'base-uri': '\'none\'',
    'connect-src': dev ? '\'self\' ws:' : '\'self\'',
    'font-src': '\'self\'',
    'form-action': '\'self\'',
    'frame-ancestors': '\'none\'',
    'img-src': '\'self\' data:',
    'manifest-src': '\'self\'',
    'media-src': '\'self\'',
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
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Ignoré par les navigateurs en HTTP : sans effet sur le développement local.
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}

/** Ajoute le nonce aux balises script et style produites par Nuxt. */
export function addNonce(html: string, nonce: string): string {
  return html.replace(/<(script|style)(?=[\s>])/gi, `<$1 nonce="${nonce}"`)
}
