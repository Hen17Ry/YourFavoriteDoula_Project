import { AdditiveBlending, Color, CustomBlending, DoubleSide, DstColorFactor, ShaderMaterial, ZeroFactor } from 'three'
import type { Texture } from 'three'

/** Valeurs partagées par toutes les matières. */
export const commun = {
  temps: { value: 0 },
  aube: { value: 0 },
  brume: { value: new Color('#d9cff0') },
  profond: { value: new Color('#b9b3dd') },
  matin: { value: new Color('#fbe3d0') },
  dedans: { value: 0 },
}

const outils = /* glsl */`
  uniform float temps, aube, dedans;
  uniform vec3 brume, profond, matin;
  float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // Ciel et brume partagent la même couleur : les toits et la rue s'y fondent.
  vec3 ciel(float h) {
    vec3 nuit = mix(brume, profond, smoothstep(5.0, 26.0, h) * .85);
    nuit = mix(nuit, vec3(.62, .70, .90), smoothstep(-2.0, -14.0, h) * .35);
    vec3 jour = mix(matin, vec3(.72, .80, .93), smoothstep(3.0, 24.0, h) * .8);
    return mix(nuit, jour, aube);
  }
  void sortir(vec3 c, float a) {
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (grain(gl_FragCoord.xy + fract(temps)) - .5) / 200.0;
  }
`

const debout = /* glsl */`
  varying vec2 vUv; varying vec3 vMonde;
  void main() {
    vUv = uv;
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p;
    vMonde = p.xyz;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`

/** Pierre, zinc, meubles : la lumière est déjà calculée dans la texture. */
export function matiereCalculee(map: Texture, interieur = false) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...commun, map: { value: map } },
    defines: interieur ? { INTERIEUR: 1 } : {},
    vertexShader: debout,
    fragmentShader: /* glsl */`
      uniform sampler2D map; varying vec2 vUv; varying vec3 vMonde;
      ${outils}
      void main() {
        vec3 c = texture2D(map, vUv).rgb;
        #ifndef INTERIEUR
          // L'aube descend du toit vers la rue
          float touche = smoothstep(0.0, 1.0, aube * 2.2 - (1.0 - clamp((vMonde.y + 4.0) / 16.0, 0.0, 1.0)));
          float y = dot(c, vec3(.2126, .7152, .0722));
          c = mix(c, y * vec3(2.05, 1.72, 1.5) + .05, touche * .85);
          float d = distance(cameraPosition, vMonde);
          // De près, les montants éclairés restent crème, jamais blanc pur
          c *= mix(vec3(1.0), vec3(.86, .78, .80), max(dedans * step(d, 5.0), 1.0 - smoothstep(.8, 3.5, d)));
          float f = 1.0 - exp(-max(0.0, d - 3.0) * .034);
          f = max(f, smoothstep(-1.5, -9.0, vMonde.y));
          f = max(f, smoothstep(5.0, 13.0, abs(vMonde.x)) * .9);
          f = max(f, smoothstep(8.0, 15.0, vMonde.y) * .8);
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
  uniform sampler2D ombre;
  // Elle berce : le bassin glisse, le buste suit un peu plus tard. Une oscillation toutes les 4 secondes.
  float silhouette(vec2 p, float flou) {
    float h = clamp(p.y, 0.0, 1.0);
    float a = sin(temps * 1.5708), b = sin(temps * 1.5708 - .55);
    p.x -= .012 * a * smoothstep(.05, .45, h) + .02 * b * h * h;
    p.y -= .003 * abs(a) * h;
    // Trois flous préparés d'avance dans la texture
    vec3 o = texture2D(ombre, p).rgb;
    float s = flou < .5 ? mix(o.r, o.g, flou * 2.0) : mix(o.g, o.b, flou * 2.0 - 1.0);
    vec2 bord = smoothstep(vec2(0.0), vec2(.04), p) * smoothstep(vec2(1.0), vec2(.96), p);
    return s * bord.x * bord.y;
  }
`

/** Voilage éclairé par derrière, en deux pans qui s'écartent. */
export function matiereVoilage(ombre: Texture) {
  return new ShaderMaterial({
    side: DoubleSide, transparent: true,
    uniforms: { ...commun, ombre: { value: ombre }, ouvert: { value: 0 }, lampe: { value: 1 }, presence: { value: 1 }, souffle: { value: 1 } },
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
        vec2 q = (vPlan + vec2(vPli * .006, 0.0) - vec2(-.15, .98)) / 2.42 + .5;
        float s = silhouette(q, .12 + .5 * (1.0 - clamp(q.y * 1.3, 0.0, 1.0))) * presence;
        vec3 voile = mix(chaud, chaud * vec3(.34, .25, .38) + vec3(.045, .025, .075), s * .92);
        vec3 eteint = vec3(.50, .47, .74) * (1.0 - .25 * dense);
        vec3 jour = vec3(1.0, .93, .84) * (1.0 - .16 * dense);
        vec3 c = mix(eteint, voile, lampe);
        c = mix(c, jour, aube);
        float d = distance(cameraPosition, vMonde);
        c = mix(c, ciel(vMonde.y), (1.0 - exp(-max(0.0, d - 3.0) * .034)) * .45);
        sortir(c, mix(.985, .9, ouvert));
      }`,
  })
}

/** Son ombre sur le mur de la chambre : elle assombrit la peinture sans la recouvrir. */
export function matiereOmbreMur(ombre: Texture) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: DstColorFactor, blendDst: ZeroFactor,
    uniforms: { ...commun, ombre: { value: ombre }, force: { value: 0 } },
    vertexShader: debout,
    fragmentShader: /* glsl */`
      uniform float force; varying vec2 vUv; varying vec3 vMonde;
      ${outils} ${bercer}
      void main() {
        float s = silhouette(vUv, .7) * force;
        gl_FragColor = vec4(mix(vec3(1.0), vec3(.66, .58, .74), s), 1.0);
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

/** Fenêtres des autres : un rideau chaud, sans détail. `force` règle chaque fenêtre. */
export function matiereFenetres() {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    uniforms: commun,
    vertexShader: /* glsl */`
      attribute float force; varying float vForce; varying vec2 vUv; varying vec3 vMonde;
      void main() {
        vForce = force; vUv = uv;
        vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vMonde = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      varying float vForce; varying vec2 vUv; varying vec3 vMonde; ${outils}
      void main() {
        float pli = .5 + .5 * sin(vUv.x * 70.0 + sin(vUv.x * 13.0) * 2.0);
        vec3 c = mix(vec3(1.0, .80, .52), vec3(.94, .60, .42), length(vUv - vec2(.5, .6))) * (1.0 - .16 * pli);
        c = mix(c, vec3(1.0, .93, .82), aube * .8);
        float d = distance(cameraPosition, vMonde);
        c = mix(c, ciel(vMonde.y), (1.0 - exp(-max(0.0, d - 3.0) * .034)) * .5);
        sortir(c, clamp(vForce, 0.0, 1.0));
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
