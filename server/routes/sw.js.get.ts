import { readAlert } from '../utils/contents/published'
import { buildServiceWorker } from '../utils/offline-page'
import { usePrisma } from '../utils/prisma'

/** Relu à chaque visite (« no-store ») : une nouvelle version remplace l'ancienne aussitôt. */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Content-Type', 'text/javascript; charset=utf-8')
  return buildServiceWorker((await readAlert(usePrisma())).page)
})
