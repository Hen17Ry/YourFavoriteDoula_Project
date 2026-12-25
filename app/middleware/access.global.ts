import type { Role, Stage } from '#shared/utils/paths'
import { getHomePath, getNextPath } from '#shared/utils/paths'

declare module '#app' {
  interface PageMeta {
    /**
     * Qui peut ouvrir la page. Obligatoire : sans cette ligne, la page répond 404.
     * `guest` : page de connexion, qui renvoie à l'accueil une personne déjà connectée.
     */
    access?: 'public' | 'guest' | 'setup' | 'verify' | 'mother' | 'doula'
  }
}

async function getStatus(): Promise<{ stage: Stage | null, role: Role | null }> {
  if (import.meta.server) {
    const auth = await useRequestEvent()!.context.getAuth!()
    return { stage: auth?.stage ?? null, role: auth?.role ?? null }
  }
  return $fetch('/api/session')
}

/** Refuse par défaut. Les données d'une page privée sont protégées en plus par leur route d'API. */
export default defineNuxtRouteMiddleware(async (to) => {
  const { access } = to.meta
  if (access === 'public') return
  // Maquettes : absentes de la version de production.
  if (import.meta.dev && to.path.startsWith('/dev/')) return
  if (!access) throw createError({ status: 404, statusText: 'Not Found', fatal: true })

  if (access === 'guest') {
    // Redis en panne : la page s'affiche, et le formulaire expliquera le problème.
    const { stage, role } = await getStatus().catch(() => ({ stage: null, role: null }))
    return stage === 'full' ? navigateTo(getHomePath(role!)) : undefined
  }

  const { stage, role } = await getStatus()
  if (!stage || !role) return navigateTo({ path: '/connexion', query: { retour: to.path } })
  if (stage !== 'full') return access === stage ? undefined : navigateTo(getNextPath(stage, role, to.path))
  if (access === 'setup' || access === 'verify') return navigateTo(getHomePath(role))
  // Le même refus que pour une page qui n'existe pas.
  if ((access === 'mother') !== (role === 'MOTHER')) throw createError({ status: 404, statusText: 'Not Found', fatal: true })
})
