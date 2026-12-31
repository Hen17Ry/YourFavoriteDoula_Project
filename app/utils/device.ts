/** iPhone ou iPad, même quand l'iPad se présente comme un Mac. */
export const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
/** Ouvert depuis l'icône de l'écran d'accueil. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches
/** Demande l'accord de l'appareil, dans le geste même d'enregistrer : Safari le refuse à un autre moment. */
export async function subscribeDevice(applicationServerKey: string): Promise<{ endpoint: string } | { problem: 'refused' | 'failed' }> {
  if (await Notification.requestPermission() !== 'granted') return { problem: 'refused' }
  try {
    // Sans page hors connexion installée, cette attente ne finirait jamais : le bouton resterait sans réponse
    const { pushManager } = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('absent')), 10_000))])
    const { endpoint } = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
    return { endpoint }
  }
  catch {
    return { problem: 'failed' }
  }
}
export const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
