import { createReadStream } from 'node:fs'
import type { Readable } from 'node:stream'
import type { H3Event } from 'h3'
import { createError, getRequestHeader, sendStream, setResponseHeaders, setResponseStatus } from 'h3'
import { getByteRange } from './range'

/** Envoie un fichier du disque, entier ou par morceaux. L'accès est déjà vérifié par la route. `sheetName` : il se télécharge sous ce nom, sans s'ouvrir ici. `read` : pour un fichier chiffré. */
export function sendFile(event: H3Event, { path, size, type, read = (start, end) => createReadStream(path, { start, end }) }: { path: string, size: number, type: string, read?: (start: number, end: number) => Readable }, sheetName?: string) {
  setResponseHeaders(event, { 'Content-Type': type, 'Accept-Ranges': 'bytes', ...sheetName ? { 'Content-Disposition': `attachment; filename="${sheetName}"` } : {} })
  const range = getByteRange(getRequestHeader(event, 'range'), size)
  if (range === 'invalid') {
    setResponseHeaders(event, { 'Content-Range': `bytes */${size}` })
    throw createError({ statusCode: 416, statusMessage: 'Range Not Satisfiable' })
  }
  const { start, end } = range ?? { start: 0, end: size - 1 }
  if (range) {
    setResponseStatus(event, 206)
    setResponseHeaders(event, { 'Content-Range': `bytes ${start}-${end}/${size}` })
  }
  setResponseHeaders(event, { 'Content-Length': end - start + 1 })
  return sendStream(event, read(start, end))
}
