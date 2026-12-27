import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { IMAGE_WIDTHS } from './check'
import { getFilesFolder } from './folder'

/** Efface du disque un envoi arrêté ou les images d'un article jamais publié. Les noms viennent de la base, tirés au hasard. */
export async function eraseFiles(assetId: string): Promise<void> {
  const names = [`${assetId}.part`, ...IMAGE_WIDTHS.map(width => `${assetId}-${width}.webp`)]
  for (const name of names) await rm(join(getFilesFolder(), name), { force: true })
}
