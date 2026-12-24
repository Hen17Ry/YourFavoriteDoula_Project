import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { cadrage, DEBUTS, DUREES, HAUT, LARGE, TOTAL } from './decoupage'
import { construireLieu, etatInitial } from './lieu'
import type { Lieu } from './lieu'
import type { Qualite } from './qualite'
import { creerRegulateur } from './regulateur'

gsap.registerPlugin(ScrollTrigger)

interface Options {
  story: HTMLElement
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
export async function lancerRecit({ story, canvas, qualite, adaptatif, signal, pret, abandon }: Options) {
  const lieu: Lieu = await construireLieu(canvas, qualite === 'legere', signal)
  const etat = etatInitial()
  const cadre: number[] = []
  let cadres = LARGE
  let visible = true
  let fini = false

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
    lieu.regler(etat, temps)
    lieu.dessiner()
  }

  // ---- Une seule chronologie, en écrans de défilement ----
  const souris = window.matchMedia('(pointer: fine)').matches
  const contexte = gsap.context(() => {
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: story, start: 'top top', end: 'bottom bottom', scrub: souris ? true : 0.35 },
    })
    const a = (scene: number, part: number) => DEBUTS[scene - 1]! + part * DUREES[scene - 1]!
    tl.to(etat, { t: TOTAL, duration: TOTAL }, 0)
      .to(etat, { ouvert: 1, duration: 0.6, ease: 'sine.inOut' }, a(2, 0.73))
      .to(etat, { chambre: 1, duration: 0.01 }, a(3, 0.04))
      .to(etat, { telephone: 1, duration: 0.3 }, a(3, 0.32))
      .to(etat, { telephone: 0, duration: 0.25 }, a(3, 0.45))
      .to(etat, { ombre: 1, duration: 0.5 }, a(3, 0.08))
      .to(etat, { doula: 1, duration: 0.35, ease: 'power1.in' }, a(4, 0.5))
      .to(etat, { autres: 1, duration: 1.3 }, a(5, 0.12))
      .to(etat, { aube: 1, duration: 1.9, ease: 'sine.inOut' }, a(6, 0))
      .to(etat, { six: 1, duration: 1.7 }, a(6, 0.25))
      .to(etat, { final: 1, duration: 1.1, ease: 'sine.inOut' }, a(7, 0.1))

    // Textes : chacun vit dans sa propre section, donc jamais l'un sur l'autre
    gsap.utils.toArray<HTMLElement>('.recit-texte', story).forEach((texte, i) => {
      texte.querySelectorAll<HTMLElement>('[data-a]').forEach((p) => {
        const part = Number(p.dataset.a)
        if (part < 0) return
        tl.fromTo(p, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.24, ease: 'power1.out' }, a(i + 1, part))
      })
      // La brume qui porte le texte arrive avec lui
      if (i) tl.fromTo(texte, { '--brume-texte': 0 }, { '--brume-texte': 1, 'duration': 0.35 }, a(i + 1, Number(texte.querySelector<HTMLElement>('[data-a]')!.dataset.a)) - 0.05)
      if (i < DUREES.length - 1) tl.to(texte, { opacity: 0, duration: 0.24 }, DEBUTS[i + 1]! - 1)
    })
    tl.set({}, {}, TOTAL)
  }, story)

  // ---- Défilement adouci à la souris, natif au doigt ----
  const lenis = souris ? new Lenis({ autoRaf: false, lerp: 0.1, anchors: true }) : null
  lenis?.on('scroll', ScrollTrigger.update)

  // ---- Qualité adaptative ----
  const surveiller = (duree: number) => {
    const decision = regulateur.image(duree)
    if (decision === 'abandon') abandon()
    else if (decision === 'netteté') mesurer()
  }

  const battement = (temps: number, delta: number) => {
    lenis?.raf(temps * 1000)
    if (!visible || fini) return
    if (adaptatif) surveiller(delta)
    if (!fini) dessiner(temps)
  }

  const taille = new ResizeObserver(mesurer)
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
    contexte.revert()
    lieu.liberer()
  }

  mesurer()
  ScrollTrigger.update()
  // Prépare les matières avant d'afficher, pour éviter un blocage au premier défilement
  await lieu.renderer.compileAsync(lieu.scene, lieu.camera)
  if (signal.aborted) {
    nettoyer()
    return nettoyer
  }
  dessiner(gsap.ticker.time)
  gsap.ticker.add(battement)
  taille.observe(canvas)
  vue.observe(canvas)
  canvas.addEventListener('webglcontextlost', perdu)
  pret()
  return nettoyer
}
