import {
  BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry,
  Points, Quaternion, Scene, SRGBColorSpace, NoColorSpace, Texture, Vector3, WebGLRenderer, LinearFilter, LinearMipmapLinearFilter,
} from 'three'
import type { Material, ShaderMaterial } from 'three'
import { BLOCS } from './decoupage'
import {
  commun, matiereCalculee, matiereCiel, matiereEcran, matiereFenetres, matiereLueur, matierePiece, matierePoussiere, matiereVoilage,
} from './matieres'

export interface Etat {
  t: number
  lampe: number
  ouvert: number
  chambre: number
  telephone: number
  voile: number
  doula: number
  autres: number
  aube: number
  six: number
  final: number
}

export const etatInitial = (): Etat => ({
  t: 0, lampe: 1, ouvert: 0, chambre: 0, telephone: 0, voile: 0.42, doula: 0, autres: 0, aube: 0, six: 0, final: 0,
})

interface Lot { min: number[], size: number[], vertices: number, indices: number, wide: boolean, position: number, uv: number, index: number }

const DOSSIER = '/facade'
const TRAVEE = 2.4
const ETAGE = 3.1
/** Semaine du programme derrière chacune des six premières fenêtres : l'étage du haut d'abord, de gauche à droite. */
const RANGS = [5, 4, 3, 2, 1, 0]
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
  const [brut, facade, facadeJour, rue, rueJour, murs, objets, elle, mere, pieces, matin] = await Promise.all([
    lire(`${DOSSIER}/lieu.bin`, signal).then(r => r.arrayBuffer()),
    ...['facade', 'facade_jour', 'rue', 'rue_jour', 'murs', 'objets', 'elle'].map(nom => lireTexture(`${nom}${taille}`, signal)),
    ...['mere', 'pieces', 'matin'].map(nom => lireTexture(nom, signal)),
  ] as [Promise<ArrayBuffer>, ...Promise<Texture>[]]) as [ArrayBuffer, ...Texture[]] as [ArrayBuffer, Texture, Texture, Texture, Texture, Texture, Texture, Texture, Texture, Texture, Texture]
  const textures = [facade, facadeJour, rue, rueJour, murs, objets, elle, mere, pieces, matin]
  signal.throwIfAborted()

  const longueur = new DataView(brut).getUint32(0, true)
  const lots = JSON.parse(new TextDecoder().decode(new Uint8Array(brut, 4, longueur))) as Record<string, Lot>
  const base = 4 + longueur

  const geometrie = (nom: string) => {
    const l = lots[nom]!
    const g = new BufferGeometry()
    // Le fichier a trois nombres par sommet ; la carte graphique les lit par quatre
    const serre = new Uint16Array(brut, base + l.position, l.vertices * 3), place4 = new Uint16Array(l.vertices * 4)
    for (let i = 0, j = 0; j < serre.length; i += 4, j += 3) place4.set(serre.subarray(j, j + 3), i)
    g.setAttribute('position', new BufferAttribute(place4, 4, true))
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

  // Deux immeubles face à face. Le sien fait l'angle : à gauche, le ciel.
  const pierre = matiereCalculee(facade, facadeJour)
  const dehors = matiereCalculee(rue, rueJour)
  const hasard = (n: number) => {
    const x = Math.sin(n * 127.1) * 43758.5453
    return x - Math.floor(x)
  }
  const demiTour = new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, RUE)
  const place = (x: number, y: number, z = 0, tour = 0, taille = 1) => new Matrix4().compose(
    new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), tour), new Vector3(taille, taille, taille))
  const semer = (nom: string, matiere: ShaderMaterial, places: Matrix4[]) => {
    const { g, pose } = geometrie(nom)
    const m = new InstancedMesh(g, matiere, places.length)
    places.forEach((p, i) => m.setMatrixAt(i, p.clone().multiply(pose)))
    m.frustumCulled = false
    scene.add(m)
    return m
  }
  const SOL = -2 * ETAGE

  const immeuble = (enFace: boolean) => {
    const places: Record<string, Matrix4[]> = {}
    const poser = (nom: string, m: Matrix4) => (places[nom] ??= []).push(enFace ? demiTour.clone().multiply(m) : m)
    const toit = enFace ? 3 : 1
    const [debut, fin] = enFace ? [leger ? -3 : -4, leger ? 3 : 4] : [-2, leger ? 3 : 4]
    for (let x = debut; x <= fin; x++) {
      for (let y = -2; y <= toit; y++) {
        const ici = place(x * TRAVEE, y * ETAGE)
        const ouverte = enFace && Math.abs(x) <= 1 && (y === 0 || y === 1)
        if (y === toit) poser('facade_t', ici)
        else if (y > -2) poser(!enFace && !x && !y ? 'facade_c' : ouverte ? 'facade_o' : hasard(x * 7.3 + y * 3.1 + (enFace ? 5 : 1)) < (enFace ? 0.25 : 0.5) ? 'facade_a' : 'facade_b', ici)
        else poser(enFace ? (x === 1 ? 'boulangerie' : x === -1 ? 'porte' : 'vitrine') : x === 1 ? 'porte' : 'vitrine', ici)
      }
    }
    for (const x of enFace ? [-2.5, 1.5] : [-1.5, 2.5]) poser('cheminee', place(x * TRAVEE, toit * ETAGE + 2.75, -0.9))
    for (let x = debut - 4; x <= fin + 2; x++) poser('sol', place(x * TRAVEE, SOL))
    for (const x of enFace ? [2.45] : [-1.55, 2.5]) poser('reverbere', place(x * TRAVEE, SOL, 1.55))
    // Peu d'objets, chacun à une place crédible
    if (enFace) {
      for (const [x, y] of [[-1, 0], [1, 1], [2, 1], [-3, 0], [0, 2]] as const) poser('jardiniere', place(x * TRAVEE, y * ETAGE + 0.72, 0.36, 0, 0.95))
      for (const [x, y, d] of [[0, 0, 0.42], [-2, 1, -0.4]] as const) poser('plante', place(x * TRAVEE + d, y * ETAGE + 0.12, 0.12, x, 0.8))
      poser('linge', place(-1 * TRAVEE, ETAGE + 0.52, 0.2))
      poser('velo', place(-1.35 * TRAVEE, SOL, 0.42, 0.06))
      poser('chat', place(1 * TRAVEE - 0.32, 0.12, 0.17, 0.5, 1.15))
    }
    else {
      for (const [x, y] of [[-1, 0], [1, -1], [2, 0]] as const) poser('jardiniere', place(x * TRAVEE, y * ETAGE + 0.72, 0.36, 0, 0.95))
      poser('plante', place(0.44, 0.12, 0.13, 1, 0.66))
      poser('linge', place(-1 * TRAVEE, -ETAGE + 0.52, 0.2))
      poser('chat', place(TRAVEE - 0.36, 0.12, 0.19, -0.55, 1.2))
      poser('velo', place(1.75 * TRAVEE, SOL, 0.42, 0.06))
      // Au bout de la rue, d'autres toits dans la brume
      for (let x = 0; x < 6; x++) {
        const [cx, base] = [-9 - x * TRAVEE, x < 3 ? 0 : 1]
        for (let y = -4; y <= base; y++) poser(y === base ? 'facade_t' : 'facade_a', place(cx, y * ETAGE, -17))
      }
      poser('cheminee', place(-11.5, 2.75, -17.9))
    }
    return Object.entries(places).map(([nom, ou]) => semer(nom, nom.startsWith('facade') ? pierre : dehors, ou))
  }
  const sienne = immeuble(false)
  const enFace = immeuble(true)

  // Sa chambre, et elle, assise de dos
  const chambre = ([['murs', murs], ['objets', objets], ['elle', elle]] as const).map(([nom, t]) => {
    const { g, pose } = geometrie(nom)
    const m = new Mesh(g, matiereCalculee(t))
    if (nom === 'elle') m.material.defines.BERCER = 1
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
  const voilage = new Mesh(pan, matiereVoilage(mere))
  const voilageFinal = new Mesh(pan, matiereVoilage(mere))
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
  const ecran = plan(0.066, 0.142, matiereEcran())
  ecran.position.set(0.115, 0.5695, -4.09)
  ecran.rotation.set(-Math.PI / 2, 0, 0.28)
  ecran.renderOrder = 2
  const lueurEcran = plan(0.62, 0.62, matiereLueur('#b9b4f5'))
  lueurEcran.position.set(0.115, 0.574, -4.09)
  lueurEcran.rotation.x = -Math.PI / 2
  lueurEcran.renderOrder = 3

  // Les fenêtres d'en face. La première est celle de la doula ; les six premières, celles du programme.
  const autres: [number, number, string][] = [
    [-1, 0, '#ffe0a3'], [0, 0, '#ffcfa6'], [1, 0, '#f6d0e0'], [-1, 1, '#ffd9b0'], [0, 1, '#fff0c2'], [1, 1, '#dfd0ff'],
    [0, 2, '#ffd3a8'], [-2, 1, '#ffe6b0'], [2, 0, '#ffcab0'], [-3, 0, '#ffe0b8'], [2, 2, '#e6d6ff'], [-2, -1, '#ffd9a8'], [3, 1, '#ffe9bd'],
  ]
  const fenetres = new InstancedMesh(new PlaneGeometry(1.15, 2.3), matiereFenetres(), autres.length)
  const attribut = (nom: string, valeurs: number[], taille = 1) => {
    const a = new InstancedBufferAttribute(new Float32Array(valeurs), taille)
    fenetres.geometry.setAttribute(nom, a)
    return a
  }
  const forces = attribut('force', autres.map(() => 0))
  const ecarts = attribut('ecart', autres.map(() => 0))
  attribut('passe', autres.map((_, i) => [0, 6, 8].includes(i) ? 0.3 + i / 10 : 0))
  attribut('teinte', autres.flatMap(([, , c]) => new Color(c).toArray()), 3)
  autres.forEach(([x, y], i) => fenetres.setMatrixAt(i, demiTour.clone().multiply(place(-x * TRAVEE, y * ETAGE + 1.27, i < 6 ? -0.36 : -0.2))))
  fenetres.frustumCulled = false
  fenetres.renderOrder = 3
  scene.add(fenetres)

  // Derrière les six premières, six vraies pièces, chacune dans une case de la même image
  const matierePieces = matierePiece(pieces)
  const interieurs = [0, 1, 2, 3, 4, 5].map((i) => {
    const g = new PlaneGeometry(2.7, 3.375)
    const uv = g.getAttribute('uv') as BufferAttribute
    const c = RANGS[i]!
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) + c % 3) / 3, (Math.floor(c / 3) + 1 - uv.getY(k)) / 2)
    const m = new Mesh(g, matierePieces)
    const [x, y] = autres[i]!
    m.applyMatrix4(demiTour.clone().multiply(place(-x * TRAVEE, y * ETAGE + 1.4, -1.25)))
    scene.add(m)
    return m
  })
  const gMatin = new PlaneGeometry(3.2, 3.2)
  const uvMatin = gMatin.getAttribute('uv') as BufferAttribute
  for (let k = 0; k < uvMatin.count; k++) uvMatin.setY(k, 1 - uvMatin.getY(k))
  const interieurMatin = new Mesh(gMatin, matierePiece(matin))
  interieurMatin.applyMatrix4(demiTour.clone().multiply(place(0.42, ETAGE + 1.35, -1.6)))
  scene.add(interieurMatin)

  // Réverbères la nuit, boulangerie à l'aube
  const lampes = ([[-1.55, 1.55], [2.5, 1.55], [-2.45, RUE - 1.55]] as const).map(([x, z]) => {
    const l = plan(2.6, 2.6, matiereLueur('#ffd6a0'))
    l.position.set(x * TRAVEE, SOL + 3.15, z)
    l.renderOrder = 6
    return l
  })
  const four = plan(4.2, 3.6, matiereLueur('#ffc27a'))
  four.position.set(-1 * TRAVEE, SOL + 1.35, RUE - 0.4)
  four.rotation.y = Math.PI
  four.renderOrder = 6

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
      commun.voile.value = etat.voile
      const z = camera.position.z
      const dansLaRue = z > -0.35
      ciel.position.copy(camera.position).add(new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(60))
      ciel.quaternion.copy(camera.quaternion)
      ciel.scale.setScalar(70)

      sienne.forEach(m => (m.visible = etat.chambre < 0.5 || (etat.doula > 0 && etat.autres === 0)))
      const bloc3 = etat.t > BLOCS[2]!.debut
      enFace.forEach(m => (m.visible = etat.chambre > 0.5))
      chambre.forEach(m => (m.visible = etat.ouvert > 0.002 && etat.autres < 0.02))
      voilage.visible = etat.autres < 0.02
      voilage.material.uniforms.ouvert!.value = etat.ouvert
      voilage.material.uniforms.lampe!.value = etat.lampe
      voilage.material.uniforms.presence!.value = 1 - doux((etat.ouvert - 0.02) * 6)
      voilageFinal.visible = bloc3
      voilageFinal.material.uniforms.ouvert!.value = 0.55 + etat.final * 0.4
      voilageFinal.material.uniforms.souffle!.value = 1 + etat.final * 2.5

      lueur.visible = dansLaRue && etat.autres < 0.02
      lueur.material.uniforms.force!.value = 0.2 * etat.lampe * doux((z - 1.2) / 3) * (1 + 0.03 * Math.sin(temps * 1.3))
      ecran.visible = lueurEcran.visible = poussiere.visible = etat.ouvert > 0.3 && etat.autres < 0.02
      ecran.material.uniforms.force!.value = etat.telephone
      lueurEcran.material.uniforms.force!.value = etat.telephone * 0.3
      poussiere.material.uniforms.force!.value = doux((etat.ouvert - 0.4) * 2) * (1 - doux(etat.doula * 2)) * 0.8

      autres.forEach((_, i) => {
        const allumee = i === 0 ? etat.doula : doux(etat.autres * (autres.length - 1) - i + 1)
        // Le programme ouvre ses fenêtres dans l'ordre, en commençant par l'étage du haut
        const ouverture = i < 6 ? doux(etat.six * 6 - RANGS[i]!) : 0
        forces.setX(i, bloc3 && i === 4 ? 0 : allumee * (i < 6 ? 1 : 1 - etat.aube * 0.55))
        ecarts.setX(i, bloc3 && i < 6 ? 0.85 : ouverture)
      })
      forces.needsUpdate = ecarts.needsUpdate = true
      interieurs.forEach((m, i) => (m.visible = etat.six > 0 && !(bloc3 && i === 4)))
      interieurMatin.visible = bloc3
      const scintille = 1 + 0.03 * Math.sin(temps * 2.1)
      lampes.forEach((l, i) => {
        l.visible = i < 2 ? etat.chambre < 0.5 : etat.autres > 0 || etat.doula > 0
        l.quaternion.copy(camera.quaternion)
        l.material.uniforms.force!.value = 0.5 * (1 - doux(etat.aube * 1.4)) * scintille
      })
      four.visible = etat.aube > 0
      four.material.uniforms.force!.value = 0.32 * doux(etat.aube * 2 - 0.6) * scintille
      fenetres.visible = etat.chambre > 0.5
    },

    dessiner() { renderer.render(scene, camera) },

    liberer() {
      const vus = new Set<{ dispose: () => void }>(textures)
      scene.traverse((o) => {
        const m = o as Mesh
        if (m.geometry) vus.add(m.geometry)
        if (m.material) vus.add(m.material as Material)
        if (o instanceof InstancedMesh) vus.add(o)
      })
      vus.forEach(x => x.dispose())
      for (const t of textures) (t.image as unknown as ImageBitmap).close()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

export type Lieu = Awaited<ReturnType<typeof construireLieu>>
