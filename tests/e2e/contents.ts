import type { Page } from '@playwright/test'
import sharp from 'sharp'
import type { Body } from '../../shared/utils/content-fields'
import { db } from '../db/factories'
import type { Client } from './client'
import { BASE } from './client'
import { expect } from './test'

/** Un aplat de couleur, jamais une fausse photo. Avec une position GPS, comme sur un téléphone. */
export const flatPhoto = (width = 1000, height = 1250, background = '#e9b9c2') => sharp({ create: { width, height, channels: 3, background } }).jpeg().withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 0/1' } }).toBuffer()

export const enterAs = (page: Page, client: Client) => page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])

/** Envoie une image par les mêmes routes que l'éditeur, en un morceau. */
export async function sendImage(client: Client, contentId: string, data: Buffer) {
  const { id } = (await client.send('POST', '/api/files/start', { contentId, kind: 'IMAGE', size: data.length, label: 'aplat.jpg' })).data as { id: string }
  await putPart(client, id, data)
  const { data: file } = await client.send('POST', '/api/files/finish', { id })
  return { file: file.id as string, alt: 'Un aplat rose', width: file.width as number, height: file.height as number }
}
export async function putPart(client: Client, id: string, data: Buffer, offset = 0) {
  const { request } = await import('node:https')
  return new Promise<number>((resolve, reject) => {
    const { hostname, port, host } = new URL(BASE)
    request({
      host: '127.0.0.1', servername: hostname, port, path: `/api/files/part?id=${id}&offset=${offset}`, method: 'PUT', localAddress: client.ip, rejectUnauthorized: false,
      headers: { host, 'origin': BASE, 'content-type': 'application/octet-stream', 'content-length': data.length, 'cookie': [...client.cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
    }, response => response.resume().on('end', () => resolve(response.statusCode!))).on('error', reject).end(data)
  })
}
export async function save(client: Client, id: string, change: Body) {
  const { revision, body } = (await client.send('GET', `/api/contents/detail?id=${id}`)).data as { revision: number, body: Body }
  const { status } = await client.send('PUT', '/api/contents/save', { id, revision, body: { ...body, ...change } })
  expect(status).toBe(200)
}
/** Un article complet, prêt à relire. */
export async function writeArticle(client: Client, title: string) {
  const { id } = (await client.send('POST', '/api/admin/articles', { title })).data as { id: string }
  await save(client, id, {
    excerpt: 'Un article écrit pour les tests, sans aucun conseil de santé.', author: 'Awa', image: await sendImage(client, id, await flatPhoto(1200, 800, '#c9b8dc')),
    body: [{ kind: 'title', text: 'Une première partie' }, { kind: 'text', text: 'Une phrase de test, puis une autre.' }, { kind: 'list', items: ['Un élément', 'Un autre'] }, { kind: 'box', text: 'Un encadré de test.' }],
    sources: [{ name: 'Source de test', url: 'https://www.sante.fr/' }],
  })
  return id
}
export async function writeProfile(client: Client, words: Body = {}, background?: string) {
  const { id } = (await client.send('GET', '/api/doula/profile')).data as { id: string }
  await save(client, id, {
    portrait: await sendImage(client, id, await flatPhoto(1000, 1250, background)), intro: 'Texte de test à la première personne. Je réponds le matin.', path: 'Un parcours écrit pour les tests.',
    training: 'Une formation de test', languages: ['fr', 'es'], love: 'Une phrase de test.', ...words,
  })
  await client.send('PUT', '/api/doula/profile/photo', { agreed: true })
  return id
}
/** Demande la mise en ligne de la dernière version envoyée, comme une page à jour. */
export async function publish(admin: Client, id: string) {
  const { submittedId } = await db.content.findUniqueOrThrow({ where: { id } })
  return admin.send('POST', '/api/admin/contents/publish', { id, versionId: submittedId ?? id })
}
/** Relu par une personne de test, puis mis en ligne : ces textes n'existent que dans la base de test. */
export async function publishAll(admin: Client, reviewer: Client | null, ids: string[]) {
  if (reviewer) await reviewer.send('PUT', '/api/reviewer/profile', { publicName: 'Camille Test', title: 'personne de test', showsName: true })
  for (const id of ids) {
    if (reviewer) {
      expect((await admin.send('POST', '/api/contents/submit', { id })).status).toBe(200)
      const { submittedId } = await db.content.findUniqueOrThrow({ where: { id } })
      expect((await reviewer.send('POST', '/api/reviewer/decide', { id, versionId: submittedId, decision: 'APPROVED', note: '' })).status).toBe(200)
    }
    const { status, data } = await publish(admin, id)
    expect(status, JSON.stringify(data)).toBe(200)
  }
}
