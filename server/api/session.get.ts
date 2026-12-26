import { getAuth } from '../utils/auth'

/** Où en est cette personne ? Pour choisir l'écran, jamais pour protéger une donnée. */
export default defineEventHandler(async (event) => {
  const auth = await getAuth(event)
  return { stage: auth?.stage ?? null, role: auth?.role ?? null, paused: auth?.isPaused ?? false }
})
