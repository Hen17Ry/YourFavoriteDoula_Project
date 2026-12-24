/** complete : ordinateur capable. legere : mobile ou machine modeste. fixe : images et texte. */
export type Qualite = 'complete' | 'legere' | 'fixe'

interface Reseau { saveData?: boolean, effectiveType?: string }

export function qualiteForcee(): Qualite | undefined {
  const valeur = new URLSearchParams(location.search).get('qualite')
  return valeur === 'complete' || valeur === 'legere' || valeur === 'fixe' ? valeur : undefined
}

export function choisirQualite(): Qualite {
  // Maquette : ?qualite=legere force un niveau, pour les captures et les mesures
  const force = qualiteForcee()
  if (force) return force

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'fixe'
  const { connection, deviceMemory } = navigator as Navigator & { connection?: Reseau, deviceMemory?: number }
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '')) return 'fixe'

  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  if (!gl) return 'fixe'
  const infos = gl.getExtension('WEBGL_debug_renderer_info')
  const carte = String(gl.getParameter(infos ? infos.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  // Rendu calculé par le processeur : trop lent pour une animation
  if (/swiftshader|llvmpipe|software/i.test(carte)) return 'fixe'

  const modeste = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900
    || (deviceMemory ?? 8) <= 4 || navigator.hardwareConcurrency <= 4
  return modeste ? 'legere' : 'complete'
}
