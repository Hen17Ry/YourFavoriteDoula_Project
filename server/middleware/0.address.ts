import { getReadableAddress } from '../utils/address'

export default defineEventHandler((event) => {
  const readable = getReadableAddress(event.path)
  if (!readable) return
  // Sans page d'erreur : Vue Router y relirait la même adresse
  if (!['GET', 'HEAD'].includes(event.method)) {
    setResponseStatus(event, 400, 'Bad Request')
    return ''
  }
  return sendRedirect(event, readable, 302)
})
