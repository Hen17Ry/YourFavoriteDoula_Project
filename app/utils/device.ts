/** iPhone ou iPad, même quand l'iPad se présente comme un Mac. */
export const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
/** Ouvert depuis l'icône de l'écran d'accueil. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches
/** Demande l'accord de l'appareil, dans le geste même d'enregistrer : Safari le refuse à un autre moment. */
export async function subscribeDevice(applicationServerKey: string): Promise<{ endpoint: string } | { problem: 'refused' | 'failed' }> {
  if (await Notification.requestPermission() !== 'granted') return { problem: 'refused' }
  try {
    const { pushManager } = await navigator.serviceWorker.ready
    const { endpoint } = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
    return { endpoint }
  }
  catch {
    return { problem: 'failed' }
  }
}
export const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
