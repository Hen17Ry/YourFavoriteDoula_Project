import { randomBytes, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { PrismaClient } from '../../../prisma/generated/client'
import { PART_SIZE } from '../../../shared/utils/content-fields'
import type { FileKind } from '../../../shared/utils/content-fields'
import type { Writer } from '../contents/drafts'
import { canRead, canWrite } from '../contents/drafts'
import { useBunny, useLocalMedia, useMedia } from '../media'
import type { UploadTarget } from '../media/provider'
import { readable, readReviewer } from '../contents/review'
import { checkType, dropVideoPlace, isSafePdf, rebuildImage } from './check'
import { eraseFiles } from './erase'
import { getFilesFolder } from './folder'

/** Un envoi abandonné s'efface après un jour. */
const ABANDONED = 24 * 60 * 60_000
/** Envois et fichiers par contenu : assez pour travailler, pas pour remplir le disque. */
const MAX_FILES = 60
const partPath = (assetId: string) => join(getFilesFolder(), `${assetId}.part`)
export const imagePath = (assetId: string, width: number) => join(getFilesFolder(), `${assetId}-${width}.webp`)

/** Le contenu auquel le fichier appartient : qui peut l'écrire peut lui donner un fichier. */
async function findFile(db: PrismaClient, actor: Writer, id: string, isAllowed = canWrite) {
  const file = await db.contentFile.findUnique({ where: { id } })
  const content = file && await db.content.findUnique({ where: { id: file.contentId }, select: { kind: true, ownerId: true } })
  return file && content && isAllowed(actor, content) ? file : null
}

export type Started = { status: 'started', id: string, received: number, target: UploadTarget } | { status: 'unknown' | 'full' | 'closed' }
/** Commence un envoi. Les images et les fiches restent chez nous ; une vidéo ou un audio va où le service le demande. */
export async function startUpload(db: PrismaClient, actor: Writer, { contentId, kind, size, label }: { contentId: string, kind: FileKind, size: number, label: string }): Promise<Started> {
  const content = await db.content.findUnique({ where: { id: contentId }, select: { kind: true, ownerId: true } })
  if (!content || !canWrite(actor, content)) return { status: 'unknown' }
  if (await db.contentFile.count({ where: { contentId } }) >= MAX_FILES) return { status: 'full' }
  const assetId = randomBytes(16).toString('hex')
  const target = kind === 'IMAGE' ? { protocol: 'parts' as const } : await useMedia()?.startUpload({ kind: kind.toLowerCase() as 'video', assetId, size }) ?? null
  if (!target) return { status: 'closed' }
  await mkdir(getFilesFolder(), { recursive: true, mode: 0o700 })
  const { id } = await db.contentFile.create({ data: { contentId, kind, size, label, assetId, uploadedBy: actor.userId }, select: { id: true } })
  return { status: 'started', id, received: 0, target }
}

/** Où reprendre après une coupure. */
export async function readUpload(db: PrismaClient, actor: Writer, id: string) {
  const file = await findFile(db, actor, id)
  return file && { state: file.state, received: file.received, size: file.size }
}

/** Écrit un morceau à sa place exacte. Reçu deux fois, il s'écrit au même endroit : rien n'est doublé. */
export async function writePart(db: PrismaClient, actor: Writer, id: string, offset: number, part: Buffer): Promise<{ received: number } | null> {
  const file = await findFile(db, actor, id)
  if (!file || file.state !== 'UPLOADING') return null
  if (offset > file.received || part.length > PART_SIZE || part.length === 0 || offset + part.length > file.size) return { received: file.received }
  const handle = await open(partPath(file.assetId), offset === 0 ? 'w' : 'r+', 0o600)
  try {
    await handle.write(part, 0, part.length, offset)
    await handle.sync()
  }
  finally {
    await handle.close()
  }
  const received = Math.max(file.received, offset + part.length)
  await db.contentFile.updateMany({ where: { id, state: 'UPLOADING', received: { lt: received } }, data: { received } })
  return { received }
}

export type Finished = { status: 'ready', file: { id: string, kind: FileKind, label: string, size: number, width: number | null, height: number | null } } | { status: 'unknown' | 'partial' | 'type' | 'image' | 'pdf' }
const finishing = new Map<string, Promise<Finished>>()
/** Deux demandes pour le même envoi n'en font qu'une : sinon la même vidéo partirait deux fois chez Bunny. */
export async function finishUpload(db: PrismaClient, actor: Writer, id: string): Promise<Finished> {
  if (!await findFile(db, actor, id)) return { status: 'unknown' }
  const work = finishing.get(id) ?? finish(db, actor, id).finally(() => finishing.delete(id))
  finishing.set(id, work)
  return work
}

/** Regarde le vrai contenu, puis donne au fichier son nom définitif. Refusé : il est effacé du disque aussitôt. */
async function finish(db: PrismaClient, actor: Writer, id: string): Promise<Finished> {
  const file = await findFile(db, actor, id)
  if (!file) return { status: 'unknown' }
  const { assetId, kind, label, size } = file
  if (file.state === 'READY') return { status: 'ready', file: { id, kind, label, size, width: file.width, height: file.height } }
  if (file.received !== size || (await stat(partPath(assetId)).catch(() => null))?.size !== size) return { status: 'partial' }
  // Le contrôle porte sur une copie : un morceau envoyé au même moment n'y touche plus
  const path = join(getFilesFolder(), `${assetId}.${randomUUID()}`)
  await copyFile(partPath(assetId), path, constants.COPYFILE_FICLONE)
  const refuse = async (status: 'type' | 'image' | 'pdf') => {
    await eraseFiles(assetId)
    await db.contentFile.deleteMany({ where: { id } })
    return { status }
  }
  const type = await checkType(path, kind)
  if (!type) return refuse('type')
  let place: { width: number, height: number } | null = null, stored = assetId
  if (kind === 'IMAGE') {
    place = await rebuildImage(path, width => imagePath(assetId, width))
    if (!place) return refuse('image')
    // L'original part avec tout ce qu'il cachait
    await rm(path, { force: true })
  }
  else {
    if (type === 'pdf' && !isSafePdf(await readFile(path))) return refuse('pdf')
    if (type === 'mp4' || type === 'm4a') await dropVideoPlace(path)
    const videos = kind === 'VIDEO' ? useBunny() : null
    if (videos) {
      // En panne : l'envoi reste entier chez nous, et « Réessayer » repart d'ici
      stored = await videos.store(path, (await stat(path)).size).catch(async (error: unknown) => {
        await rm(path, { force: true })
        throw error
      })
      await rm(path, { force: true })
    }
    else await rename(path, join(getFilesFolder(), `${assetId}.${type}`))
  }
  await db.contentFile.update({ where: { id }, data: { state: 'READY', type, assetId: stored, ...place ?? {} } })
  await rm(partPath(assetId), { force: true })
  return { status: 'ready', file: { id, kind, label, size, width: place?.width ?? null, height: place?.height ?? null } }
}

/** Envois commencés et jamais finis. Un fichier terminé n'est jamais effacé tout seul : une ancienne version peut le citer. */
export async function eraseAbandoned(db: PrismaClient, now = new Date()): Promise<number> {
  const rows = await db.contentFile.findMany({ where: { state: 'UPLOADING', createdAt: { lt: new Date(now.getTime() - ABANDONED) } }, select: { id: true, assetId: true }, take: 200 })
  for (const { id, assetId } of rows) {
    await eraseFiles(assetId)
    await db.contentFile.deleteMany({ where: { id, state: 'UPLOADING' } })
  }
  return rows.length
}

/** Un fichier déjà vérifié, pour l'éditeur ou la relecture. Un relecteur ne voit que ceux des textes qu'il peut lire. */
export async function findPreview(db: PrismaClient, actor: Writer, id: string, width: number): Promise<{ path: string, size: number, type: string } | { address: string } | null> {
  const isReviewer = actor.role === 'REVIEWER'
  const file = isReviewer ? await db.contentFile.findUnique({ where: { id } }) : await findFile(db, actor, id, canRead)
  if (file?.state !== 'READY') return null
  if (isReviewer) {
    const body = { select: { body: true } }
    const content = await db.content.findFirst({ where: { id: file.contentId, ...readable((await readReviewer(db, actor.userId)).domains) }, select: { submitted: body, published: body } })
    // Un fichier ajouté au brouillon après l'envoi n'a pas été donné à relire
    if (!JSON.stringify([content?.submitted?.body, content?.published?.body]).includes(id)) return null
  }
  if (file.kind === 'VIDEO' && useBunny()) {
    const address = (await useBunny()!.getSources({ assetId: file.assetId }))?.sources.at(-1)?.src
    return address ? { address } : null
  }
  if (file.kind !== 'IMAGE') return await useLocalMedia()?.find(file.kind.toLowerCase() as 'video', file.assetId) ?? null
  const path = imagePath(file.assetId, width), size = (await stat(path).catch(() => null))?.size
  return size ? { path, size, type: 'image/webp' } : null
}
