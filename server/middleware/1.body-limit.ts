import { checkBodySize } from '../utils/body-limit'

export default defineEventHandler((event) => {
  const statusCode = checkBodySize({
    contentLength: getRequestHeader(event, 'content-length'),
    transferEncoding: getRequestHeader(event, 'transfer-encoding'),
  }, `${event.method} ${event.path.split('?')[0]}`)
  if (!statusCode) return

  // Le corps n'est pas lu : la connexion doit être fermée.
  setResponseHeader(event, 'Connection', 'close')
  throw createError({
    statusCode,
    statusMessage: statusCode === 413 ? 'Payload Too Large' : 'Length Required',
  })
})
