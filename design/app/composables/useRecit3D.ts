import { choisirQualite, qualiteForcee } from '../facade3d/qualite'

/**
 * Charge la 3D après l'affichage du texte et de l'image, et la retire en quittant la page.
 * Three.js, GSAP et Lenis ne sont téléchargés que si l'appareil peut les utiliser.
 */
export function useRecit3D(story: Ref<HTMLElement | null>, canvas: Ref<HTMLCanvasElement | null>) {
  const enScene = ref(false)
  const qualite = ref<string>()
  const annulation = import.meta.client ? new AbortController() : undefined
  let nettoyer: (() => void) | undefined

  const arreter = () => {
    enScene.value = false
    nettoyer?.()
    nettoyer = undefined
  }

  onMounted(async () => {
    const signal = annulation!.signal
    // Si le système passe en mouvement réduit pendant la visite
    window.matchMedia('(prefers-reduced-motion: reduce)')
      .addEventListener('change', e => e.matches && arreter(), { signal })

    const choix = choisirQualite()
    qualite.value = choix
    if (choix === 'fixe') return
    if (document.readyState !== 'complete') await new Promise(r => window.addEventListener('load', r, { once: true }))
    await new Promise<void>(r => 'requestIdleCallback' in window ? window.requestIdleCallback(() => r(), { timeout: 1200 }) : setTimeout(r, 200))
    if (signal.aborted || !story.value || !canvas.value) return
    try {
      const { lancerRecit } = await import('../facade3d/recit')
      nettoyer = await lancerRecit({
        story: story.value,
        canvas: canvas.value,
        qualite: choix,
        adaptatif: !qualiteForcee(),
        signal,
        pret: () => { enScene.value = true },
        abandon: () => {
          qualite.value = 'fixe'
          arreter()
        },
      })
      if (signal.aborted) arreter()
    }
    catch {
      // Fichier manquant ou WebGL refusé : les images fixes et le texte restent en place
      qualite.value = 'fixe'
      arreter()
    }
  })

  onBeforeUnmount(() => {
    annulation?.abort()
    arreter()
  })

  return { enScene, qualite }
}
