import { createCipheriv, createDecipheriv } from 'node:crypto'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * Un enregistrement sur le disque. Chiffré par morceaux de 64 Ko, chacun avec sa preuve : on peut lire le milieu sans tout ouvrir, et un
 * morceau changé, déplacé, ou un fichier raccourci, ne s'ouvre pas. La clé ne sert qu'à un seul fichier : un numéro de morceau ne revient jamais.
 */
const CHUNK = 64 * 1024, TAG = 16
interface Place { key: Buffer, id: string, size: number }
const toIv = (index: number) => {
  const iv = Buffer.alloc(12)
  iv.writeUInt32BE(index, 8)
  return iv
}
const toPlace = ({ id, size }: Place, index: number) => Buffer.from(`recording\0${id}\0${size}\0${index}`)

/** Chiffre le fichier. Le résultat n'a son vrai nom qu'une fois entier : une coupure au milieu ne laisse pas un faux fichier. Renvoie sa taille. */
export async function sealFile(source: string, target: string, { key, id }: Pick<Place, 'key' | 'id'>): Promise<number> {
  await mkdir(dirname(target), { recursive: true, mode: 0o700 })
  const draft = `${target}.partiel`, input = await open(source, 'r')
  try {
    const { size } = await input.stat(), output = await open(draft, 'w', 0o600), bytes = Buffer.alloc(CHUNK)
    try {
      for (let index = 0; index * CHUNK < size; index++) {
        const length = Math.min(CHUNK, size - index * CHUNK), { bytesRead } = await input.read(bytes, 0, length, index * CHUNK)
        if (bytesRead !== length) throw new Error('Fichier incomplet')
        const cipher = createCipheriv('aes-256-gcm', key, toIv(index)).setAAD(toPlace({ key, id, size }, index))
        await output.write(Buffer.concat([cipher.update(bytes.subarray(0, length)), cipher.final(), cipher.getAuthTag()]))
      }
      await output.sync()
    }
    finally {
      await output.close()
    }
    await rename(draft, target)
    return size
  }
  catch (error) {
    await rm(draft, { force: true })
    throw error
  }
  finally {
    await input.close()
  }
}

/** Les octets de `start` à `end` compris, un morceau à la fois en mémoire. */
export async function* readSealed(path: string, place: Place, start: number, end: number): AsyncGenerator<Buffer> {
  const file = await open(path, 'r')
  try {
    for (let index = Math.floor(start / CHUNK); index * CHUNK <= end; index++) {
      const from = index * CHUNK, length = Math.min(CHUNK, place.size - from), sealed = Buffer.alloc(length + TAG)
      const { bytesRead } = await file.read(sealed, 0, sealed.length, index * (CHUNK + TAG))
      if (bytesRead !== sealed.length) throw new Error('Fichier incomplet')
      const decipher = createDecipheriv('aes-256-gcm', place.key, toIv(index), { authTagLength: TAG }).setAAD(toPlace(place, index)).setAuthTag(sealed.subarray(length))
      const plain = Buffer.concat([decipher.update(sealed.subarray(0, length)), decipher.final()])
      yield plain.subarray(Math.max(0, start - from), Math.min(length, end - from + 1))
    }
  }
  finally {
    await file.close()
  }
}
