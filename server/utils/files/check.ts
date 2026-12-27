import { open } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'
import sharp from 'sharp'
import type { FileKind } from '../../../shared/utils/content-fields'

/** Le vrai type d'un fichier : ses premiers octets, jamais son nom ni ce que le navigateur annonce. */
export type RealType = 'jpeg' | 'png' | 'webp' | 'mp4' | 'webm' | 'mp3' | 'm4a' | 'pdf'
const ALLOWED: Record<FileKind, RealType[]> = { IMAGE: ['jpeg', 'png', 'webp'], VIDEO: ['mp4', 'webm'], AUDIO: ['mp3', 'm4a'], SHEET: ['pdf'] }

export function readType(head: Buffer): RealType | null {
  const text = head.toString('latin1')
  if (head[0] === 0xFF && head[1] === 0xD8 && head[2] === 0xFF) return 'jpeg'
  if (text.startsWith('\x89PNG\r\n\x1A\n')) return 'png'
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'webp'
  if (text.slice(4, 8) === 'ftyp') return /^(?:M4A |M4B )/.test(text.slice(8, 12)) ? 'm4a' : 'mp4'
  if (head.readUInt32BE(0) === 0x1A45DFA3) return text.includes('webm') ? 'webm' : null
  if (text.startsWith('ID3') || (head[0] === 0xFF && (head[1]! & 0xE6) === 0xE2)) return 'mp3'
  if (text.startsWith('%PDF-1.') || text.startsWith('%PDF-2.')) return 'pdf'
  return null
}
/** Null : ce n'est pas un fichier de cette sorte. */
export async function checkType(path: string, kind: FileKind): Promise<RealType | null> {
  const file = await open(path, 'r')
  try {
    const head = Buffer.alloc(64)
    await file.read(head, 0, 64, 0)
    const type = readType(head)
    return type && ALLOWED[kind].includes(type) ? type : null
  }
  finally {
    await file.close()
  }
}

export const IMAGE_WIDTHS = [480, 960, 1600] as const
/** Une image de 200 octets peut en cacher une de plusieurs milliards de points. */
const MAX_PIXELS = 60_000_000
/**
 * Recrée l'image à partir de ses points : position GPS, appareil, date, profil et tout le reste disparaissent avec l'original.
 * Null : illisible, ou trop grande.
 */
export async function rebuildImage(source: string, getPath: (width: number) => string): Promise<{ width: number, height: number } | null> {
  try {
    const image = sharp(source, { limitInputPixels: MAX_PIXELS, failOn: 'error', animated: false }).autoOrient()
    const { width, height } = (await image.clone().toBuffer({ resolveWithObject: true })).info
    // Trop petite, elle serait floue
    if (width < 400 || height < 300) return null
    for (const size of IMAGE_WIDTHS) await image.clone().resize({ width: size, withoutEnlargement: true }).webp({ quality: 78, effort: 4 }).toFile(getPath(size))
    const largest = Math.min(width, IMAGE_WIDTHS.at(-1)!)
    return { width: largest, height: Math.max(1, Math.round(height * largest / width)) }
  }
  catch {
    return null
  }
}

/** Ce qu'une fiche à imprimer n'a jamais : un script, un programme à lancer, un fichier caché, un formulaire qui envoie. */
const DANGER = /\/(?:JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData|GoToE|GoToR|Movie|Sound|Encrypt)(?![A-Za-z])/
const MAX_STREAM = 20 * 1024 * 1024
const readNames = (text: string) => text.replace(/#([0-9a-f]{2})/gi, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16)))
/** Un mot d'un PDF. Les six espaces du format, NUL et saut de page compris. La phrase entre parenthèses se lit à part. */
const WORD = /[\0\t\n\f\r ]+|%[^\r\n]*|\/[^\0\t\n\f\r ()<>[\]{}/%]*|<<|>>|<[^<>]*>|[[\]{}]|[^\0\t\n\f\r ()<>[\]{}/%]+/y
/** La fin d'une phrase, ou -1 : elle ne se ferme pas. */
function closeWords(text: string, start: number): number {
  for (let at = start, depth = 0; at < text.length; at++) {
    const letter = text[at]
    if (letter === '\\') at++
    else if (letter === '(') depth++
    else if (letter === ')' && --depth === 0) return at + 1
  }
  return -1
}
/**
 * Un paquet d'objets : ouvert et regardé. Sa longueur doit être écrite une seule fois, en clair, et tomber juste ; tout ce qui n'est
 * pas « rien » ou « FlateDecode, seul » est refusé. Rend la taille lue, ou null.
 */
function openPack(words: string[], found: Buffer): number | null {
  const place = words.indexOf('/Length'), size = words[place + 1] ?? ''
  if (place < 0 || words.lastIndexOf('/Length') !== place || !/^\d{1,9}$/.test(size) || words[place + 3] === 'R') return null
  // Entre la fin annoncée et « endstream » : un retour à la ligne, rien d'autre
  if (Number(size) > found.length || !/^(?:\r\n|\n|\r)?$/.test(found.toString('latin1', Number(size)))) return null
  const data = found.subarray(0, Number(size))
  if (words.some(word => ['/DecodeParms', '/DP', '/F', '/FFilter'].includes(word))) return null
  const at = words.indexOf('/Filter')
  let plain = data
  if (at >= 0) {
    const [first, second, third] = words.slice(at + 1)
    if (words.lastIndexOf('/Filter') !== at || !(first === '/FlateDecode' || (first === '[' && second === '/FlateDecode' && third === ']'))) return null
    try {
      // Coupé avant sa fin : la suite pourrait cacher quelque chose
      const { buffer, engine } = inflateSync(data, { maxOutputLength: MAX_STREAM, info: true }) as unknown as { buffer: Buffer, engine: { bytesWritten: number } }
      // Un second paquet collé derrière le premier
      if (engine.bytesWritten !== data.length) return null
      plain = buffer
    }
    catch {
      return null
    }
  }
  return DANGER.test(readNames(plain.toString('latin1'))) ? null : plain.length
}
/**
 * Lit le fichier mot à mot, comme un lecteur de PDF. Ses objets peuvent être compressés, et leurs noms déguisés
 * (« /J#61vaScript ») : tout est ouvert avant de regarder. Ce que ce contrôle ne comprend pas est refusé. Les octets d'une image,
 * eux, ne veulent rien dire : « /JS » s'y trouve parfois par hasard.
 */
export function isSafePdf(file: Buffer): boolean {
  const text = file.toString('latin1')
  if (!/%%EOF[\0\t\n\f\r ]*$/.test(text.slice(-1024))) return false
  // Les mots du dictionnaire en cours, puis du dernier fermé
  let words: string[] = [], depth = 0, isClosed = false, from = 0, opened = 0
  for (let at = 0; at < text.length;) {
    if (text[at] === '(') {
      const end = closeWords(text, at)
      if (end < 0 || text.slice(at, end).includes('stream')) return false
      ;[at, isClosed] = [end, false]
      continue
    }
    WORD.lastIndex = at
    const raw = WORD.exec(text)?.[0]
    if (!raw) return false
    at += raw.length
    if (/^[\0\t\n\f\r ]/.test(raw)) continue
    if (raw === 'stream') {
      const end = text.indexOf('endstream', at)
      if (!isClosed || end < 0 || DANGER.test(readNames(text.slice(from, at)))) return false
      // Le format n'accepte que ces deux débuts : avec un autre, chaque lecteur commencerait ailleurs
      const line = text.startsWith('\r\n', at) ? 2 : text[at] === '\n' ? 1 : 0
      if (!line) return false
      const start = at + line, inside = readNames(text.slice(start, end))
      // Un type ou une longueur qui ne correspondent pas : un lecteur pourrait lire autre chose que nous
      const type = words.indexOf('/Type'), length = words.indexOf('/Length')
      if ((type >= 0 && !words[type + 1]?.startsWith('/')) || (length >= 0 && words[length + 3] !== 'R' && Number(words[length + 1]) > end - start)) return false
      // De vrais objets cachés dans les octets d'une image
      if (/[\d\0\t\n\f\r ]obj(?![a-z])/.test(inside) && (DANGER.test(inside) || /\/(?:ObjStm|First)(?![A-Za-z])/.test(inside))) return false
      // Un paquet d'objets se reconnaît à « First », même si son type n'est pas écrit
      if (words.includes('/ObjStm') || words.includes('/First')) {
        const size = openPack(words, file.subarray(start, end))
        if (size === null || (opened += size) > 4 * MAX_STREAM) return false
      }
      ;[from, at, isClosed] = [end + 9, end + 9, false]
      continue
    }
    if (raw.includes('stream')) return false
    if (raw.startsWith('%')) continue
    if (raw === '<<' && depth++ === 0) words = []
    if (raw === '>>' && --depth < 0) return false
    isClosed = raw === '>>' && depth === 0
    words.push(raw.startsWith('/') ? readNames(raw) : raw)
  }
  return depth === 0 && !DANGER.test(readNames(text.slice(from)))
}

/**
 * Un téléphone écrit le lieu du tournage dans la vidéo. Ces boîtes (« udta », « meta ») deviennent « free » : même taille, donc
 * rien ne bouge dans le fichier, et leur contenu est remplacé par des zéros.
 */
export async function dropVideoPlace(path: string): Promise<void> {
  const file = await open(path, 'r+')
  try {
    await walk(file, 0, (await file.stat()).size, 0)
  }
  finally {
    await file.close()
  }
}
const INSIDE = new Set(['moov', 'trak', 'moof', 'traf'])
const HIDDEN = new Set(['udta', 'meta', 'uuid'])
async function walk(file: FileHandle, from: number, to: number, depth: number): Promise<void> {
  const head = Buffer.alloc(16)
  for (let at = from, count = 0; at + 8 <= to && depth < 5 && count < 100_000; count++) {
    await file.read(head, 0, 16, at)
    let size = head.readUInt32BE(0), start = 8
    const name = head.toString('latin1', 4, 8)
    if (size === 1) [size, start] = [Number(head.readBigUInt64BE(8)), 16]
    if (size === 0) size = to - at
    if (size < start || at + size > to) return
    if (HIDDEN.has(name)) {
      await file.write(Buffer.from('free', 'latin1'), 0, 4, at + 4)
      const zeros = Buffer.alloc(64 * 1024)
      for (let place = at + start; place < at + size; place += zeros.length) await file.write(zeros, 0, Math.min(zeros.length, at + size - place), place)
    }
    else if (INSIDE.has(name)) await walk(file, at + start, at + size, depth + 1)
    at += size
  }
}
