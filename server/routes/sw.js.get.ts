import { buildServiceWorker } from '../utils/offline-page'

/** Relu à chaque visite (« no-store ») : une nouvelle version remplace l'ancienne aussitôt. */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'text/javascript; charset=utf-8')
  return buildServiceWorker()
})
