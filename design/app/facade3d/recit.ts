import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { BLOCS, brume, cadrage, DEBUTS, HAUT, LARGE, momentDuRecit, TOTAL } from './decoupage'
import { construireLieu, etatInitial } from './lieu'
import type { Lieu } from './lieu'
import { commun } from './matieres'
import type { Qualite } from './qualite'
import { creerRegulateur } from './regulateur'

gsap.registerPlugin(ScrollTrigger)

interface Options {
  page: HTMLElement
  canvas: HTMLCanvasElement
  qualite: Exclude<Qualite, 'fixe'>
  /** Faux quand le niveau est forcé par l'adresse : la qualité ne bouge plus. */
  adaptatif: boolean
  signal: AbortSignal
  pret: () => void
  /** La 3D ne tient pas : la page revient aux images fixes. */
  abandon: () => void
}

/** Lance le récit en 3D. Renvoie la fonction de nettoyage. */
export async function lancerRecit({ page, canvas, qualite, adaptatif, signal, pret, abandon }: Options) {
  const lieu: Lieu = await construireLieu(canvas, qualite === 'legere', signal)
  const etat = etatInitial()
  const cadre: number[] = []
  let cadres = LARGE
  let visible = true
  let fini = false
  let couvert = false
  let moment = 0

  // ---- Taille et netteté ----
  const regulateur = creerRegulateur(Math.min(window.devicePixelRatio, qualite === 'complete' ? 1.75 : 1.5))
  const mesurer = () => {
    const l = canvas.clientWidth, h = canvas.clientHeight
    if (!l || !h) return
    const densite = regulateur.nettete
    canvas.dataset.nettete = densite.toFixed(2)
    lieu.renderer.setPixelRatio(densite)
    lieu.renderer.setSize(l, h, false)
    lieu.camera.aspect = l / h
    cadres = l / h < 0.95 ? HAUT : LARGE
    lieu.poussiere.material.uniforms.echelle!.value = h * densite * 1.6
  }

  const dessiner = (temps: number) => {
    const [x, y, z, cx, cy, cz, champ] = cadrage(cadres, etat.t, cadre) as [number, number, number, number, number, number, number]
    // Respiration : à peine un centimètre, comme une caméra tenue à la main
    lieu.camera.position.set(x + Math.sin(temps * 0.31) * 0.008, y + Math.sin(temps * 0.43) * 0.007, z)
    lieu.camera.lookAt(cx, cy, cz)
    lieu.camera.fov = champ
    lieu.camera.updateProjectionMatrix()
    // La brume qui garde une zone calme pour les mots
    const vertical = cadres === HAUT
    commun.lisiere.value.set(brume(etat.t, vertical ? 2 : 1), 1.7, Number(vertical))
    lieu.regler(etat, temps)
    lieu.dessiner()
  }

  // ---- Une seule chronologie, en écrans de défilement ----
  const souris = window.matchMedia('(pointer: fine)').matches
  const contexte = gsap.context(() => {}, page)
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } })
  contexte.add(() => {
    const a = (scene: number, ecran: number) => DEBUTS[scene - 1]! + ecran
    tl.to(etat, { t: TOTAL, duration: TOTAL }, 0)
      .to(etat, { voile: 1, duration: 1.4 }, a(1, 0.4))
      .to(etat, { ouvert: 1, duration: 0.6, ease: 'sine.inOut' }, a(2, 2.35))
      .to(etat, { chambre: 1, duration: 0.01 }, a(3, 0.05))
      // Des messages arrivent, tous pour le bébé. Puis le téléphone s'éteint.
      .to(etat, { telephone: 1, duration: 0.6 }, a(3, 0.4))
      .to(etat, { telephone: 0, duration: 0.2 }, a(3, 1.5))
      .set(etat, { moment: 1 }, a(3, 1.75))
      // Elle le prend et écrit à sa doula
      .to(etat, { tenir: 1, duration: 0.5, ease: 'sine.inOut' }, a(3, 2.7))
      .to(etat, { telephone: 1, duration: 0.2 }, a(4, 0))
      .to(etat, { telephone: 0, duration: 0.2 }, a(4, 2.6))
      .to(etat, { tourner: 1, duration: 0.15 }, a(4, 2.65))
      .to(etat, { autres: 1, duration: 1.4 }, a(5, 0.3))
      // Une section de lecture couvre l'écran : la nuit a passé
      .set(etat, { aube: 0.72, tourner: 0, telephone: 1, voile: 0.55 }, a(6, -1))
      .to(etat, { aube: 1, duration: 1.3, ease: 'sine.out' }, a(6, -1))
      .to(etat, { moment: 2, duration: 0.4 }, a(6, -0.5))
      // Elle lit, et ses épaules redescendent
      .to(etat, { lacher: 1, duration: 1.2, ease: 'sine.inOut' }, a(6, 0.7))
      .set(etat, { tourner: 1 }, a(6, 2.4))
      .to(etat, { doula: 1, duration: 0.6, ease: 'sine.inOut' }, a(6, 2.75))
      .set(etat, { dehors: 1 }, a(6, 3.35))
      .to(etat, { six: 1, duration: 1.1 }, a(6, 4.1))
      .to(etat, { final: 1, duration: 1.2, ease: 'sine.inOut' }, a(7, -0.6))

    // Textes : dans une scène, ils se relaient sans jamais se croiser
    gsap.utils.toArray<HTMLElement>('.temps', page).forEach((texte) => {
      const debut = Number(texte.dataset.debut), fin = Number(texte.dataset.fin)
      if (texte.dataset.present === undefined) tl.fromTo(texte, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.16, ease: 'power1.out' }, debut)
      if (fin < TOTAL) tl.fromTo(texte, { opacity: 1 }, { opacity: 0, duration: 0.12, immediateRender: false }, fin)
    })
    tl.set({}, {}, TOTAL)
  })

  // Position des blocs dans la page, mesurée hors de la boucle d'animation
  let hauts: number[] = []
  const reperer = () => {
    const ecran = canvas.clientHeight || 1
    hauts = gsap.utils.toArray<HTMLElement>('[data-bloc]', page).map(b => (b.getBoundingClientRect().top + window.scrollY) / ecran)
  }

  // Le long du balcon : le programme avance de côté pendant qu'on descend
  const rail = page.querySelector<HTMLElement>('.rail')
  const large = gsap.matchMedia(page)
  large.add('(min-width: 64rem) and (min-height: 36rem)', () => {
    if (!rail) return
    const course = () => rail.scrollWidth - window.innerWidth
    const cadreRail = rail.closest<HTMLElement>('.balcon')!
    const etirer = () => cadreRail.style.setProperty('--course', `${course()}px`)
    etirer()
    ScrollTrigger.addEventListener('refreshInit', etirer)
    gsap.to(rail, { x: () => -course(), ease: 'none', scrollTrigger: { trigger: cadreRail, start: 'top top', end: () => `+=${course()}`, scrub: true, invalidateOnRefresh: true } })
    return () => {
      ScrollTrigger.removeEventListener('refreshInit', etirer)
      cadreRail.style.removeProperty('--course')
    }
  })

  // ---- Défilement adouci à la souris, natif au doigt ----
  const lenis = souris ? new Lenis({ autoRaf: false, lerp: 0.12, anchors: true }) : null
  lenis?.on('scroll', ScrollTrigger.update)

  // ---- Qualité adaptative ----
  const surveiller = (duree: number) => {
    const decision = regulateur.image(duree)
    if (decision === 'abandon') abandon()
    else if (decision === 'netteté') mesurer()
  }

  const battement = (temps: number, delta: number) => {
    lenis?.raf(temps * 1000)
    if (fini) return
    const cible = momentDuRecit(window.scrollY / (canvas.clientHeight || 1), hauts)
    // Au doigt, un léger retard adoucit les à-coups. Un saut par un lien reste immédiat.
    const ecart = cible - moment
    moment = souris || Math.abs(ecart) > 1.5 || Math.abs(ecart) < 0.0005 ? cible : moment + ecart * Math.min(1, delta / 120)
    tl.time(moment)
    // Une section de lecture couvre l'écran : rien à dessiner
    couvert = BLOCS.some(b => moment === b.fin || (b.debut > 0 && moment === b.debut)) && moment < TOTAL
    if (!visible || couvert) return
    if (adaptatif) surveiller(delta)
    if (!fini) dessiner(temps)
  }

  const taille = new ResizeObserver(() => {
    mesurer()
    reperer()
  })
  const vue = new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting
  })
  const perdu = (e: Event) => {
    e.preventDefault()
    abandon()
  }

  const nettoyer = () => {
    if (fini) return
    fini = true
    gsap.ticker.remove(battement)
    canvas.removeEventListener('webglcontextlost', perdu)
    taille.disconnect()
    vue.disconnect()
    lenis?.destroy()
    large.revert()
    tl.kill()
    contexte.revert()
    lieu.liberer()
  }

  mesurer()
  reperer()
  moment = momentDuRecit(window.scrollY / (canvas.clientHeight || 1), hauts)
  tl.time(moment)
  // Prépare les matières avant d'afficher, pour éviter un blocage au premier défilement
  await lieu.renderer.compileAsync(lieu.scene, lieu.camera)
  if (signal.aborted) {
    nettoyer()
    return nettoyer
  }
  dessiner(gsap.ticker.time)
  gsap.ticker.add(battement)
  taille.observe(canvas)
  taille.observe(page)
  vue.observe(canvas)
  canvas.addEventListener('webglcontextlost', perdu)
  pret()
  // La page prend sa mise en page animée : la course du programme se mesure seulement maintenant
  requestAnimationFrame(() => {
    if (!fini) ScrollTrigger.refresh()
  })
  return nettoyer
}
