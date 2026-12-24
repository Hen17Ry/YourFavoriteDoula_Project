import {
  BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry,
  Points, Quaternion, Scene, SRGBColorSpace, NoColorSpace, Texture, Vector3, WebGLRenderer, LinearFilter, LinearMipmapLinearFilter,
} from 'three'
import type { Material, ShaderMaterial } from 'three'
import {
  commun, matiereCalculee, matiereCiel, matiereEcran, matiereFenetres, matiereLueur, matiereOmbreMur, matierePoussiere, matiereVoilage,
} from './matieres'

export interface Etat {
  t: number
  lampe: number
  ouvert: number
  chambre: number
  telephone: number
  ombre: number
  doula: number
  autres: number
  aube: number
  six: number
  final: number
}

export const etatInitial = (): Etat => ({
  t: 0, lampe: 1, ouvert: 0, chambre: 0, telephone: 0, ombre: 0, doula: 0, autres: 0, aube: 0, six: 0, final: 0,
})

interface Lot { min: number[], size: number[], vertices: number, indices: number, wide: boolean, position: number, uv: number, index: number }

const DOSSIER = '/facade'
const TRAVEE = 2.4
const ETAGE = 3.1
/** Profondeur de la rue. */
const RUE = 9

async function lire(url: string, signal: AbortSignal) {
  const reponse = await fetch(url, { signal })
  if (!reponse.ok) throw new Error(`Fichier 3D indisponible (${reponse.status})`)
  return reponse
}

async function lireTexture(nom: string, signal: AbortSignal, couleur = true) {
  const image = await createImageBitmap(await (await lire(`${DOSSIER}/${nom}.webp`, signal)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const texture = new Texture(image as unknown as HTMLImageElement)
  texture.flipY = false
  texture.colorSpace = couleur ? SRGBColorSpace : NoColorSpace
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

/** Construit le lieu entier. `leger` réduit textures et répétitions, pas le récit. */
export async function construireLieu(canvas: HTMLCanvasElement, leger: boolean, signal: AbortSignal) {
  const taille = leger ? '-1024' : ''
  const [brut, facade, murs, objets, ombre] = await Promise.all([
    lire(`${DOSSIER}/lieu.bin`, signal).then(r => r.arrayBuffer()),
    lireTexture(`facade${taille}`, signal),
    lireTexture(`murs${taille}`, signal),
    lireTexture(`objets${taille}`, signal),
    lireTexture('ombre', signal, false),
  ])
  signal.throwIfAborted()

  const longueur = new DataView(brut).getUint32(0, true)
  const lots = JSON.parse(new TextDecoder().decode(new Uint8Array(brut, 4, longueur))) as Record<string, Lot>
  const base = 4 + longueur

  const geometrie = (nom: string) => {
    const l = lots[nom]!
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Uint16Array(brut, base + l.position, l.vertices * 4), 4, true))
    g.setAttribute('uv', new BufferAttribute(new Uint16Array(brut, base + l.uv, l.vertices * 2), 2, true))
    g.setIndex(new BufferAttribute(new (l.wide ? Uint32Array : Uint16Array)(brut, base + l.index, l.indices), 1))
    return { g, pose: new Matrix4().compose(new Vector3(...l.min), new Quaternion(), new Vector3(...l.size)) }
  }

  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false })
  const scene = new Scene()
  const camera = new PerspectiveCamera(32, 1, 0.05, 80)

  // Ciel
  const ciel = new Mesh(new PlaneGeometry(2, 2), matiereCiel())
  ciel.frustumCulled = false
  ciel.renderOrder = -1
  scene.add(ciel)

  // Deux façades : la sienne, et celle d'en face, tournée vers elle
  const pierre = matiereCalculee(facade)
  const modeles = { a: geometrie('facade_a'), b: geometrie('facade_b'), c: geometrie('facade_c'), t: geometrie('facade_t') }
  const colonnes = leger ? 4 : 6
  const hasard = (n: number) => {
    const x = Math.sin(n * 127.1) * 43758.5453
    return x - Math.floor(x)
  }
  const demiTour = new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, RUE)

  const facadeDe = (enFace: boolean) => {
    const places: Record<'a' | 'b' | 'c' | 't', Matrix4[]> = { a: [], b: [], c: [], t: [] }
    for (let x = -colonnes; x <= 4; x++) {
      for (let y = leger ? -1 : -2; y <= 3; y++) {
        const sienne = !enFace && x === 0 && y === 0
        const type = y === 3 ? 't' : sienne ? 'c' : hasard(x * 7.3 + y * 3.1 + (enFace ? 5 : 1)) < (enFace ? 0.25 : 0.5) ? 'a' : 'b'
        places[type].push(new Matrix4().makeTranslation(x * TRAVEE, y * ETAGE, 0))
      }
    }
    return (['a', 'b', 'c', 't'] as const).filter(k => places[k].length).map((k) => {
      const m = new InstancedMesh(modeles[k].g, pierre, places[k].length)
      places[k].forEach((p, i) => m.setMatrixAt(i, (enFace ? demiTour.clone().multiply(p) : p.clone()).multiply(modeles[k].pose)))
      m.frustumCulled = false
      scene.add(m)
      return m
    })
  }
  const sienne = facadeDe(false)
  const enFace = facadeDe(true)

  // Sa chambre
  const chambre = [['murs', murs], ['objets', objets]].map(([nom, t]) => {
    const { g, pose } = geometrie(nom as string)
    const m = new Mesh(g, matiereCalculee(t as Texture, true))
    m.matrixAutoUpdate = false
    m.matrix.copy(pose)
    m.frustumCulled = false
    scene.add(m)
    return m
  })

  // Voilage : une fenêtre pour elle, une autre pour la dernière scène
  const pan = (() => {
    const colonnes = leger ? 110 : 200, lignes = 24
    const uv: number[] = [], cote: number[] = [], index: number[] = []
    for (const s of [-1, 1]) {
      const depart = uv.length / 2
      for (let j = 0; j <= lignes; j++) for (let i = 0; i <= colonnes; i++) {
        uv.push(i / colonnes, j / lignes)
        cote.push(s)
      }
      for (let j = 0; j < lignes; j++) {
        for (let i = 0; i < colonnes; i++) {
          const a = depart + j * (colonnes + 1) + i
          index.push(a, a + 1, a + colonnes + 1, a + 1, a + colonnes + 2, a + colonnes + 1)
        }
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(uv.length / 2 * 3), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    g.setAttribute('cote', new BufferAttribute(new Float32Array(cote), 1))
    g.setIndex(index)
    return g
  })()
  const voilage = new Mesh(pan, matiereVoilage(ombre))
  const voilageFinal = new Mesh(pan, matiereVoilage(ombre))
  voilageFinal.material.uniforms.presence!.value = 0
  voilageFinal.position.set(0, ETAGE, RUE)
  voilageFinal.rotation.y = Math.PI
  for (const v of [voilage, voilageFinal]) {
    v.frustumCulled = false
    v.renderOrder = 4
    scene.add(v)
  }

  const plan = (l: number, h: number, m: ShaderMaterial) => {
    const p = new Mesh(new PlaneGeometry(l, h), m)
    scene.add(p)
    return p
  }
  const lueur = plan(4.6, 5.2, matiereLueur('#fbc79a'))
  lueur.position.set(0, 1.3, 0.42)
  lueur.renderOrder = 6
  const ombreMur = plan(2.7, 2.7, matiereOmbreMur(ombre))
  ombreMur.position.set(1.02, 1.2, -4.478)
  ombreMur.renderOrder = 1
  const ecran = plan(0.066, 0.142, matiereEcran())
  ecran.position.set(0.115, 0.5695, -4.09)
  ecran.rotation.set(-Math.PI / 2, 0, 0.28)
  ecran.renderOrder = 2
  const lueurEcran = plan(0.62, 0.62, matiereLueur('#b9b4f5'))
  lueurEcran.position.set(0.115, 0.574, -4.09)
  lueurEcran.rotation.x = -Math.PI / 2
  lueurEcran.renderOrder = 3

  // Les fenêtres des autres, en face. Les six premières sont celles du programme.
  const autres: [number, number][] = [[1, 0], [-1, 0], [0, 1], [-1, 1], [1, 1], [0, 2], [-2, 1], [2, 0], [-3, 0], [2, 2], [-2, -1], [3, 1]]
  const fenetres = new InstancedMesh(new PlaneGeometry(1.12, 2.28), matiereFenetres(), autres.length)
  const forces = new InstancedBufferAttribute(new Float32Array(autres.length), 1)
  fenetres.geometry.setAttribute('force', forces)
  autres.forEach(([x, y], i) => fenetres.setMatrixAt(i, demiTour.clone().multiply(new Matrix4().makeTranslation(-x * TRAVEE, y * ETAGE + 1.27, -0.2))))
  fenetres.frustumCulled = false
  fenetres.renderOrder = 3
  scene.add(fenetres)

  const nombre = leger ? 70 : 220
  const grains = new BufferGeometry()
  grains.setAttribute('position', new BufferAttribute(Float32Array.from({ length: nombre * 3 }, (_, i) =>
    [-1.9 + 3.8 * hasard(i + 0.3), 0.35 + 2 * hasard(i + 0.7), -0.7 - 3.6 * hasard(i + 0.1)][i % 3]!), 3))
  grains.setAttribute('graine', new BufferAttribute(Float32Array.from({ length: nombre }, (_, i) => hasard(i + 9.7)), 1))
  const poussiere = new Points(grains, matierePoussiere())
  poussiere.frustumCulled = false
  poussiere.renderOrder = 7
  scene.add(poussiere)

  const doux = (x: number) => {
    const c = Math.min(1, Math.max(0, x))
    return c * c * (3 - 2 * c)
  }

  return {
    renderer, scene, camera, poussiere,

    /** Applique l'état de la chronologie à la scène. */
    regler(etat: Etat, temps: number) {
      commun.temps.value = temps
      commun.aube.value = etat.aube
      commun.dedans.value = etat.chambre * (1 - doux(etat.autres * 20))
      const z = camera.position.z
      const dehors = z > -0.35
      ciel.position.copy(camera.position).add(new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(60))
      ciel.quaternion.copy(camera.quaternion)
      ciel.scale.setScalar(70)

      sienne.forEach(m => (m.visible = etat.chambre < 0.5 || (etat.doula > 0 && etat.autres === 0)))
      enFace.forEach(m => (m.visible = etat.chambre > 0.5))
      chambre.forEach(m => (m.visible = etat.ouvert > 0.002 && etat.autres < 0.02))
      voilage.visible = etat.autres < 0.02
      voilage.material.uniforms.ouvert!.value = etat.ouvert
      voilage.material.uniforms.lampe!.value = etat.lampe
      voilage.material.uniforms.presence!.value = 1 - doux((etat.ouvert - 0.02) * 6)
      voilageFinal.visible = etat.six > 0.5
      voilageFinal.material.uniforms.ouvert!.value = etat.final * 0.8
      voilageFinal.material.uniforms.souffle!.value = 1 + etat.final * 2.5

      lueur.visible = dehors && etat.autres < 0.02
      lueur.material.uniforms.force!.value = 0.2 * etat.lampe * doux((z - 1.2) / 3) * (1 + 0.03 * Math.sin(temps * 1.3))
      ombreMur.visible = ecran.visible = lueurEcran.visible = poussiere.visible = etat.ouvert > 0.3 && etat.autres < 0.02
      ombreMur.material.uniforms.force!.value = etat.ombre
      ecran.material.uniforms.force!.value = etat.telephone
      lueurEcran.material.uniforms.force!.value = etat.telephone * 0.3
      poussiere.material.uniforms.force!.value = doux((etat.ouvert - 0.4) * 2) * (1 - doux(etat.doula * 2)) * 0.8

      autres.forEach((_, i) => {
        const allumee = i === 0 ? etat.doula : doux(etat.autres * autres.length - i)
        const module = i < 6 ? doux(etat.six * 6 - i) : 0
        forces.setX(i, Math.max(allumee * (1 - etat.aube * 0.75), module))
      })
      forces.needsUpdate = true
      fenetres.visible = etat.chambre > 0.5
    },

    dessiner() { renderer.render(scene, camera) },

    liberer() {
      const vus = new Set<{ dispose: () => void }>([facade, murs, objets, ombre, pierre])
      scene.traverse((o) => {
        const m = o as Mesh
        if (m.geometry) vus.add(m.geometry)
        if (m.material) vus.add(m.material as Material)
        if (o instanceof InstancedMesh) vus.add(o)
      })
      vus.forEach(x => x.dispose())
      for (const t of [facade, murs, objets, ombre]) (t.image as unknown as ImageBitmap).close()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

export type Lieu = Awaited<ReturnType<typeof construireLieu>>
