import { listTasks } from './contents/tasks'
import type { CodeIssue } from './contents/tasks'
import { getEnv, isTrialSite } from './env'
import { usePrisma } from './prisma'

declare global {
  /** Écrit pendant le build par nuxt.config.ts : textes « À VALIDER » laissés dans les fichiers de traduction. */
  const __CODE_ISSUES__: CodeIssue[]
}
export const getCodeIssues = (): CodeIssue[] => __CODE_ISSUES__

const FRESH = 60_000
let known = { value: false, until: 0 }
/**
 * Le site peut-il être proposé aux moteurs de recherche ? Les mêmes règles que « pnpm check:publication ». Répond aussitôt avec
 * la dernière réponse connue, et se relit derrière. Au démarrage ou en cas de doute : non.
 */
export function isPublishable(now = Date.now()): boolean {
  // Le site d'essai en ligne ne sort jamais du « noindex », même si tout y est relu
  if (isTrialSite(getEnv().APP_URL)) return false
  if (known.until <= now) {
    known = { ...known, until: now + FRESH }
    listTasks(usePrisma(), getCodeIssues())
      .then((tasks) => {
        known.value = !tasks.some(({ blocks }) => blocks)
      })
      .catch(() => {
        known.value = false
      })
  }
  return known.value
}
