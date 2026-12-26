/** iPhone ou iPad, même quand l'iPad se présente comme un Mac. */
export const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
/** Ouvert depuis l'icône de l'écran d'accueil. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches
export const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
