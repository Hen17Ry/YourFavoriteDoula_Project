import { isRoomPath } from '#shared/utils/rooms'
import { getHomePath, getNextPath, keepReturn } from '#shared/utils/paths'

declare module '#app' {
  interface PageMeta {
    /**
     * Qui peut ouvrir la page. Obligatoire : sans cette ligne, la page répond 404.
     * `guest` : page de connexion, qui renvoie à l'accueil une personne déjà connectée.
     */
    access?: 'public' | 'guest' | 'setup' | 'verify' | 'mother' | 'doula' | 'admin' | 'reviewer'
  }
}

/** Refuse par défaut. Les données d'une page privée sont protégées en plus par leur route d'API. */
export default defineNuxtRouteMiddleware(async (to, from) => {
  // Premier affichage : le serveur vient de décider avec les mêmes règles. Redemander n'apporterait qu'une panne possible.
  const { isHydrating, payload, $i18n } = useNuxtApp(), { access } = to.meta
  // Les textes de l'équipe : une mère ne les télécharge jamais. S'ils manquent, la page ne s'ouvre pas, plutôt que de montrer leurs clés.
  if ((access === 'admin' || access === 'doula') && !$i18n.te('admin.title')) $i18n.mergeLocaleMessage('fr', (await import('~~/i18n/pages/equipe.fr.json')).default)
  if (import.meta.client && isHydrating && payload.serverRendered) return

  // Même page, autre question après le # : rien de neuf à protéger, et ça doit marcher sans réseau
  if (import.meta.client && to.path === from.path && to.hash !== from.hash) return

  // La caméra et le micro ne sont permis que par les en-têtes de la page d'appel : on y entre et on en sort par une vraie page
  if (import.meta.client && to.path !== from.path && (isRoomPath(to.path) || isRoomPath(from.path))) return navigateTo(to.fullPath, { external: true })

  if (access === 'public') return
  // Maquettes : absentes de la version de production.
  if (import.meta.dev && to.path.startsWith('/dev/')) return
  if (!access) throw createError({ status: 404, statusText: 'Not Found', fatal: true })

  if (access === 'guest') {
    // Redis en panne : la page s'affiche, et le formulaire expliquera le problème.
    const { stage, role } = await getStatus().catch(() => ({ stage: null, role: null }))
    return stage === 'full' ? navigateTo(getHomePath(role!)) : undefined
  }

  const { stage, role, paused } = await getStatus()
  usePaused().value = paused
  if (!stage || !role) return navigateTo({ path: '/connexion', query: { retour: keepReturn(to) } })
  if (stage !== 'full') return access === stage ? undefined : navigateTo(getNextPath(stage, role, keepReturn(to)))
  if (access === 'setup' || access === 'verify') return navigateTo(getHomePath(role))
  // Le même refus que pour une page qui n'existe pas.
  if (access !== role.toLowerCase()) throw createError({ status: 404, statusText: 'Not Found', fatal: true })
  // En pause, ni module, ni image du programme
  if (paused && to.path.startsWith('/espace/programme')) return navigateTo('/espace')
})
