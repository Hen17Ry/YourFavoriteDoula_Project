import { AdditiveBlending, Color, DoubleSide, ShaderMaterial } from 'three'
import type { Texture } from 'three'

/** Valeurs partagées par toutes les matières. */
export const commun = {
  temps: { value: 0 },
  aube: { value: 0 },
  brume: { value: new Color('#d9cff0') },
  profond: { value: new Color('#b9b3dd') },
  matin: { value: new Color('#fde0c4') },
  /** Brume : 1 la nuit, moins dans la vue large et le matin. */
  voile: { value: 1 },
  dedans: { value: 0 },
}

const outils = /* glsl */`
  uniform float temps, aube, dedans, voile;
  uniform vec3 brume, profond, matin;
  float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // Ciel et brume partagent la même couleur : les toits et la rue s'y fondent.
  vec3 ciel(float h) {
    vec3 nuit = mix(brume, profond, smoothstep(5.0, 26.0, h) * .85);
    nuit = mix(nuit, vec3(.62, .70, .90), smoothstep(-2.0, -14.0, h) * .35);
    vec3 jour = mix(matin, vec3(.60, .75, .95), smoothstep(-1.0, 15.0, h));
    return mix(nuit, jour, aube);
  }
  void sortir(vec3 c, float a) {
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (grain(gl_FragCoord.xy + fract(temps)) - .5) / 200.0;
  }
`

const debout = /* glsl */`
  uniform float temps;
  varying vec2 vUv; varying vec3 vMonde;
  void main() {
    vUv = uv;
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p;
    #ifdef BERCER
      // Seul son buste bouge, le fauteuil reste immobile
      p.x += sin(temps * 1.5708) * .014 * smoothstep(.84, 1.25, p.y);
    #endif
    vMonde = p.xyz;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`

/** Pierre, zinc, meubles : la lumière est déjà calculée. Dehors, une image de nuit et une image de jour. */
export function matiereCalculee(map: Texture, jour?: Texture) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...commun, map: { value: map }, jour: { value: jour ?? map } },
    defines: (jour ? {} : { INTERIEUR: 1 }) as Record<string, number>,
    vertexShader: debout,
    fragmentShader: /* glsl */`
      uniform sampler2D map, jour; varying vec2 vUv; varying vec3 vMonde;
      ${outils}
      void main() {
        vec3 c = texture2D(map, vUv).rgb;
        #ifndef INTERIEUR
          // L'aube descend du toit vers la rue
          float touche = smoothstep(0.0, 1.0, aube * 2.3 - (1.0 - clamp((vMonde.y + 6.0) / 18.0, 0.0, 1.0)));
          c = mix(c, texture2D(jour, vUv).rgb, touche);
          float d = distance(cameraPosition, vMonde);
          // De près, les montants éclairés restent crème, jamais blanc pur
          c *= mix(vec3(1.0), vec3(.86, .78, .80), max(dedans * step(d, 5.0), 1.0 - smoothstep(.8, 3.5, d)) * (1.0 - aube));
          float f = 1.0 - exp(-max(0.0, d - 3.0) * .034 * voile);
          f = max(f, smoothstep(9.0, 16.0, abs(vMonde.x)) * .9 * min(1.0, voile * 1.5));
          c = mix(c, ciel(vMonde.y), clamp(f, 0.0, 1.0));
        #endif
        sortir(c, 1.0);
      }`,
  })
}

/** Fond : le ciel, en plein écran derrière tout le reste. */
export function matiereCiel() {
  return new ShaderMaterial({
    side: DoubleSide, depthWrite: false,
    uniforms: commun,
    vertexShader: debout,
    fragmentShader: /* glsl */`
      varying vec3 vMonde; ${outils}
      void main() {
        vec3 d = normalize(vMonde - cameraPosition);
        sortir(ciel(cameraPosition.y + d.y * 34.0), 1.0);
      }`,
  })
}

const bercer = /* glsl */`
  uniform sampler2D mere;
  // Elle berce : le bassin glisse, le buste suit un peu plus tard. Une oscillation toutes les 4 secondes.
  vec4 silhouette(vec2 p) {
    float h = clamp(p.y, 0.0, 1.0);
    float a = sin(temps * 1.5708), b = sin(temps * 1.5708 - .55);
    p.x -= .010 * a * smoothstep(.05, .45, h) + .016 * b * h * h;
    p.y -= .003 * abs(a) * h;
    vec4 c = texture2D(mere, vec2(p.x, 1.0 - p.y));
    vec2 bord = step(vec2(0.0), p) * step(p, vec2(1.0));
    return vec4(c.rgb, c.a * bord.x * bord.y);
  }
`

/** Voilage éclairé par derrière, en deux pans qui s'écartent. */
export function matiereVoilage(mere: Texture) {
  return new ShaderMaterial({
    side: DoubleSide, transparent: true,
    uniforms: { ...commun, mere: { value: mere }, ouvert: { value: 0 }, lampe: { value: 1 }, presence: { value: 1 }, souffle: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float cote;
      uniform float ouvert, temps, souffle;
      varying vec3 vMonde; varying vec2 vPlan; varying float vPli, vChute;
      void main() {
        float u = uv.x, v = uv.y;
        float serre = mix(1.0, .24, ouvert * (1.0 - .1 * v));
        float x = cote * (.74 - u * .77 * serre);
        float n = u * 44.0 + 2.6 * sin(u * 5.3 + cote) + cote * 1.7;
        float large = sin(n) + .45 * sin(n * .53 + 1.3) + .22 * sin(n * 2.1 + v * 1.4);
        float ampleur = mix(.019, .034, ouvert) * mix(1.0, .55, v * v);
        float air = (1.0 - v) * (1.0 - v) * souffle;
        float vague = sin(temps * .8 + u * 3.0 + cote) * .012 + sin(temps * .47 + u * 5.0) * .01;
        vec3 p = vec3(x + air * vague * .4, .1 + v * 2.42, -.4 + large * ampleur + air * vague * 1.6);
        vPli = (cos(n) + .24 * cos(n * .53 + 1.3) + .46 * cos(n * 2.1 + v * 1.4)) / 1.5;
        vPlan = vec2(cote * (.74 - u * .77), p.y); vChute = v;
        vec4 m = modelMatrix * vec4(p, 1.0); vMonde = m.xyz;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      uniform float lampe, presence, ouvert;
      varying vec3 vMonde; varying vec2 vPlan; varying float vPli, vChute;
      ${outils} ${bercer}
      void main() {
        // La lampe est derrière elle : le tissu est plus clair à sa hauteur
        float r = length((vPlan - vec2(.12, 1.5)) * vec2(1.0, .72));
        vec3 chaud = mix(vec3(1.0, .84, .68), vec3(.95, .58, .43), smoothstep(.0, 1.5, r));
        // Vu de biais, le voile est plus dense
        float dense = pow(abs(vPli), 1.6);
        chaud *= 1.0 - .20 * dense;
        chaud = mix(chaud, chaud * vec3(1.0, .90, .82), dense * .6);
        // Trame du lin, qui s'efface de loin
        vec2 fil = vPlan * 620.0;
        float proche = 1.0 - smoothstep(1.2, 3.0, distance(cameraPosition, vMonde));
        chaud *= 1.0 - proche * .05 * (sin(fil.x) * sin(fil.y));
        chaud *= 1.0 - .22 * smoothstep(.93, 1.0, vChute) - .16 * smoothstep(.06, .0, vChute);
        // Elle est là, juste derrière : on voit ses couleurs, adoucies par le tissu et ses plis
        vec2 q = (vPlan + vec2(vPli * .005, 0.0) - vec2(-.02, .98)) / 2.2 + .5;
        vec4 elle = silhouette(q);
        vec3 tissu = mix(chaud, elle.rgb * vec3(1.0, .93, .90) * (1.0 - .16 * dense) + vec3(.06, .03, .02), elle.a * presence * .9);
        vec3 eteint = vec3(.50, .47, .74) * (1.0 - .25 * dense);
        vec3 jour = vec3(1.0, .95, .88) * (1.0 - .13 * dense);
        vec3 c = mix(eteint, tissu, lampe);
        c = mix(c, jour, aube);
        float d = distance(cameraPosition, vMonde);
        c = mix(c, ciel(vMonde.y), (1.0 - exp(-max(0.0, d - 3.0) * .034 * voile)) * .45);
        sortir(c, mix(.985, .9, ouvert));
      }`,
  })
}

/** Lueur douce autour d'une fenêtre ou d'un écran. */
export function matiereLueur(couleur: string) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { ...commun, couleur: { value: new Color(couleur) }, force: { value: 0 } },
    vertexShader: debout,
    fragmentShader: /* glsl */`
      uniform vec3 couleur; uniform float force; varying vec2 vUv; varying vec3 vMonde;
      ${outils}
      void main() {
        float r = length(vUv - .5) * 2.0;
        float g = pow(max(0.0, 1.0 - r), 2.4);
        gl_FragColor = vec4(couleur * (g * force + (grain(gl_FragCoord.xy) - .5) / 220.0 * step(.002, g)), 1.0);
      }`,
  })
}

/**
 * Fenêtres des autres : un rideau chaud devant une pièce. `force` allume, `ecart` ouvre le rideau,
 * `teinte` donne à chaque lampe sa couleur, `passe` fait passer une ombre discrète.
 */
export function matiereFenetres() {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    uniforms: commun,
    vertexShader: /* glsl */`
      attribute float force, ecart, passe; attribute vec3 teinte;
      varying float vForce, vEcart, vPasse; varying vec3 vTeinte; varying vec2 vUv; varying vec3 vMonde;
      void main() {
        vForce = force; vEcart = ecart; vPasse = passe; vTeinte = teinte; vUv = uv;
        vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vMonde = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      varying float vForce, vEcart, vPasse; varying vec3 vTeinte; varying vec2 vUv; varying vec3 vMonde; ${outils}
      void main() {
        float cote = abs(vUv.x - .5) * 2.0;
        // Chaque pan se serre vers le montant
        float bord = vEcart * .8;
        float dans = smoothstep(bord - .012, bord + .012, cote);
        float u = (cote - bord) / max(.05, 1.0 - bord);
        float pli = .5 + .5 * sin(u * 34.0 + sin(u * 7.0) * 2.0 + vUv.x * 3.0);
        vec3 c = mix(vTeinte, vTeinte * vec3(.90, .72, .70), length(vUv - vec2(.5, .6))) * (1.0 - .17 * pli);
        // Quelqu'un, debout derrière le rideau : tête et épaules, très floues
        vec2 q = vUv - vec2(.5 + .16 * sin(temps * .13 + vPasse * 5.0), 0.0);
        q.x *= .49;
        float tete = 1.0 - smoothstep(.045, .085, length((q - vec2(0.0, .66)) * vec2(1.0, .95)));
        float buste = (1.0 - smoothstep(.07, .13, abs(q.x))) * (1.0 - smoothstep(.52, .60, q.y));
        c = mix(c, c * vec3(.66, .55, .66), max(tete, buste) * step(.01, vPasse) * .75);
        c = mix(c, vec3(1.0, .96, .89) * (1.0 - .1 * pli), aube * .75);
        float d = distance(cameraPosition, vMonde);
        c = mix(c, ciel(vMonde.y), (1.0 - exp(-max(0.0, d - 3.0) * .034 * voile)) * .5);
        sortir(c, clamp(vForce, 0.0, 1.0) * dans);
      }`,
  })
}

/** Une pièce derrière une fenêtre : l'image d'une vraie pièce, posée en retrait pour garder la profondeur. */
export function matierePiece(image: Texture) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...commun, image: { value: image }, nuit: { value: 0 } },
    vertexShader: debout,
    fragmentShader: /* glsl */`
      uniform sampler2D image; uniform float nuit; varying vec2 vUv; varying vec3 vMonde; ${outils}
      void main() {
        vec3 c = texture2D(image, vUv).rgb;
        c = mix(c * vec3(.62, .58, .80), c, max(aube, nuit));
        sortir(c, 1.0);
      }`,
  })
}

/** Écran du téléphone : des messages, illisibles exprès. */
export function matiereEcran() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: { ...commun, force: { value: 0 } },
    vertexShader: debout,
    fragmentShader: /* glsl */`
      uniform float force; varying vec2 vUv; varying vec3 vMonde; ${outils}
      float bulle(vec2 p, vec2 c, vec2 t) { vec2 d = abs(p - c) - t + .03; return 1.0 - smoothstep(.0, .012, length(max(d, 0.0)) - .03); }
      void main() {
        vec2 p = vec2(vUv.x, vUv.y * 2.05);
        vec3 c = mix(vec3(.42, .38, .66), vec3(.56, .52, .80), vUv.y);
        c = mix(c, vec3(1.0, .98, .96), bulle(p, vec2(.40, 1.52), vec2(.28, .085)) * step(.1, force));
        c = mix(c, vec3(1.0, .98, .96), bulle(p, vec2(.46, 1.28), vec2(.34, .085)) * step(.4, force));
        c = mix(c, vec3(1.0, .98, .96), bulle(p, vec2(.34, 1.04), vec2(.22, .085)) * step(.7, force));
        sortir(c, force);
      }`,
  })
}

/** Poussière dans la lumière de la lampe. */
export function matierePoussiere() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...commun, force: { value: 0 }, echelle: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float graine; uniform float temps, echelle; varying float vA;
      void main() {
        vec3 p = position;
        float t = temps * .05 + graine * 60.0;
        p += vec3(sin(t * 1.7 + graine * 9.0), sin(t * 1.1 + graine * 31.0) * .8, cos(t * 1.3 + graine * 17.0)) * .16;
        p.y += .05 * sin(temps * .2 + graine * 40.0);
        vec4 m = viewMatrix * modelMatrix * vec4(p, 1.0);
        float d = -m.z;
        vA = smoothstep(.25, .8, d) * smoothstep(4.2, 1.8, d) * (.35 + .65 * fract(graine * 77.0)) * (.6 + .4 * sin(temps * .7 + graine * 50.0));
        gl_PointSize = echelle * (.004 + .007 * fract(graine * 13.0)) / d;
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      uniform float force; varying float vA; ${outils}
      void main() {
        float r = length(gl_PointCoord - .5) * 2.0;
        sortir(vec3(1.0, .95, .84), vA * force * pow(max(0.0, 1.0 - r), 1.5));
      }`,
  })
}
