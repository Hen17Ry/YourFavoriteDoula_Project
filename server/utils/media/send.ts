import { createReadStream } from 'node:fs'
import type { H3Event } from 'h3'
import { createError, getRequestHeader, sendStream, setResponseHeaders, setResponseStatus } from 'h3'
import { getByteRange } from './range'

/** Envoie un fichier du disque, entier ou par morceaux. L'accès est déjà vérifié par la route. Un PDF se télécharge, il ne s'ouvre pas ici. */
export function sendFile(event: H3Event, { path, size, type }: { path: string, size: number, type: string }, sheetName: string) {
  setResponseHeaders(event, { 'Content-Type': type, 'Accept-Ranges': 'bytes', ...type === 'application/pdf' ? { 'Content-Disposition': `attachment; filename="${sheetName}"` } : {} })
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
  return sendStream(event, createReadStream(path, { start, end }))
}
