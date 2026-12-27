import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { getFilesFolder } from './folder'

/** Efface du disque un envoi arrêté ou les images d'un article jamais publié. Les noms viennent de la base, tirés au hasard. */
export async function eraseFiles(assetId: string): Promise<void> {
  const names = await readdir(getFilesFolder()).catch(() => [])
  for (const name of names) if (name.startsWith(assetId)) await rm(join(getFilesFolder(), name), { force: true })
}
