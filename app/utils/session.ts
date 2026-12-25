import type { Role, Stage } from '#shared/utils/paths'

/** Où en est cette personne ? Pour choisir l'écran, jamais pour protéger une donnée. */
export async function getStatus(): Promise<{ stage: Stage | null, role: Role | null }> {
  if (import.meta.server) {
    const auth = await useRequestEvent()?.context.getAuth?.()
    return { stage: auth?.stage ?? null, role: auth?.role ?? null }
  }
  return $fetch('/api/session')
}
