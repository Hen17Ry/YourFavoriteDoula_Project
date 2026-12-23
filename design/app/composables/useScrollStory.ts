import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

/**
 * Relie une animation au défilement de `root`, dont la scène reste en place
 * grâce à « position: sticky » : le défilement lui-même n'est jamais modifié.
 * Rien ne bouge si la personne a demandé moins d'animations.
 */
export function useScrollStory(
  root: Ref<HTMLElement | null>,
  build: (timeline: gsap.core.Timeline, desktop: boolean) => void,
) {
  let media: gsap.MatchMedia | undefined

  onMounted(() => {
    if (!root.value) return
    gsap.registerPlugin(ScrollTrigger)
    media = gsap.matchMedia(root.value)
    media.add({
      motion: '(prefers-reduced-motion: no-preference)',
      desktop: '(min-width: 1024px)',
    }, (context) => {
      if (!context.conditions?.motion) return
      build(gsap.timeline({
        defaults: { ease: 'none', duration: 1 },
        scrollTrigger: { trigger: root.value, start: 'top top', end: 'bottom bottom', scrub: 0.4 },
      }), !!context.conditions.desktop)
    })
  })

  onUnmounted(() => media?.revert())
}
