import { deflateSync } from 'node:zlib'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import start from '../../prisma/depart/carnet.json'
import { findProblems, getBodySchema } from '../../server/utils/contents/clean'
import { dropVideoPlace, isSafePdf, readType } from '../../server/utils/files/check'
import { parseModuleText } from '../../server/utils/module-text'
import { isSafeHref, writeBlocks } from '../../shared/utils/blocks'
import { FILE_RULES, getAdvice, getFields } from '../../shared/utils/content-fields'
import { diffWords, listChanges } from '../../shared/utils/diff'

describe('texte et liens', () => {
  it('seulement https, e-mail, téléphone et pages du site', () => {
    for (const href of ['https://www.sante.fr/', 'mailto:bonjour@example.com', 'tel:+33612345678', '/signes-alerte', '/articles/un-titre']) expect(isSafeHref(href), href).toBe(true)
    for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,<script>', 'http://example.com', '//example.com', '/\\example.com', 'https://', 'https://user:mdp@example.com', 'vbscript:x', 'file:///etc/passwd', 'blob:https://x/1', '']) expect(isSafeHref(href), JSON.stringify(href)).toBe(false)
  })

  it('un script reste du texte ordinaire, un lien dangereux est refusé, un champ inconnu aussi', () => {
    const schema = getBodySchema('ARTICLE', 'article:x'), script = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const parsed = schema.parse({ title: script.slice(0, 40), body: [{ kind: 'text', text: script }] })
    expect((parsed.body as { text: string }[])[0]!.text).toBe(script)
    expect(schema.safeParse({ body: [{ kind: 'link', text: 'ici', href: 'javascript:alert(1)' }] }).success).toBe(false)
    expect(schema.safeParse({ body: [{ kind: 'html', text: '<b>x</b>' }] }).success).toBe(false)
    expect(schema.safeParse({ body: [{ kind: 'text', text: 'x', style: 'color:red' }] }).success).toBe(false)
    expect(schema.safeParse({ inconnu: 'x' }).success).toBe(false)
    // Caractères qui cachent ou retournent un texte : retirés. Les espaces insécables du français restent
    expect((schema.parse({ body: [{ kind: 'text', text: 'Un\u202E caché\u200B, un\u00A0?' }] }).body as { text: string }[])[0]!.text).toBe('Un caché, un\u00A0?')
  })

  it('le texte d\'un module garde ses blocs, sans jamais laisser passer un lien dangereux', () => {
    const blocks = [{ kind: 'title' as const, text: 'Partie' }, { kind: 'text' as const, text: 'Une phrase.' }, { kind: 'list' as const, items: ['Un', 'Deux'] }, { kind: 'box' as const, text: 'À retenir.' }, { kind: 'link' as const, text: 'La source', href: 'https://www.sante.fr/' }]
    expect(parseModuleText(writeBlocks(blocks)).flatMap(part => 'blocks' in part ? part.blocks : [part])).toMatchObject(expect.arrayContaining([expect.objectContaining({ kind: 'box', text: 'À retenir.' }), expect.objectContaining({ kind: 'link', href: 'https://www.sante.fr/' })]))
    expect(JSON.stringify(parseModuleText('[clique](javascript:alert(1))'))).not.toMatch(/"href"/)
  })
})

describe('comparer deux versions', () => {
  it('montre le mot changé, et rien d\'autre', () => {
    expect(diffWords('Une phrase simple.', 'Une phrase, simple.')).toEqual([{ kind: 'same', text: 'Une ' }, { kind: 'removed', text: 'phrase' }, { kind: 'added', text: 'phrase,' }, { kind: 'same', text: ' simple.' }])
    expect(diffWords('', 'Neuf')).toEqual([{ kind: 'added', text: 'Neuf' }])
    expect(diffWords('Pareil', 'Pareil')).toEqual([{ kind: 'same', text: 'Pareil' }])
  })
  it('retrouve les deux textes entiers, même très longs', () => {
    const before = Array.from({ length: 6000 }, (_, n) => `mot${n % 97}`).join(' '), after = before.split(' ').reverse().join(' '), start = performance.now(), pieces = diffWords(before, after)
    expect(performance.now() - start).toBeLessThan(2000)
    expect(pieces.filter(({ kind }) => kind !== 'added').map(({ text }) => text).join('')).toBe(before)
    expect(pieces.filter(({ kind }) => kind !== 'removed').map(({ text }) => text).join('')).toBe(after)
  })
  it('un seul champ changé, un seul champ montré', () => {
    const fields = getFields('ARTICLE', 'article:x'), body = getBodySchema('ARTICLE', 'article:x').parse({ title: 'Titre' })
    expect(listChanges(fields, body, { ...body, excerpt: 'Neuf' }).map(({ field }) => field.name)).toEqual(['excerpt'])
  })
})

it('les conseils d\'écriture repèrent une phrase longue, sans rien bloquer', () => {
  const long = `${'mot '.repeat(40)}fin.`
  expect(getAdvice(long).longSentences).toHaveLength(1)
  expect(getAdvice('Une phrase courte. Une autre.').longSentences).toEqual([])
})

describe('fichiers', () => {
  it('le vrai type vient des octets', () => {
    const head = (text: string) => Buffer.from(text.padEnd(64, ' '), 'latin1')
    expect(readType(head('%PDF-1.7'))).toBe('pdf')
    expect(readType(head('\0\0\0\x18ftypmp42'))).toBe('mp4')
    expect(readType(head('MZ programme'))).toBeNull()
    expect(readType(head('<svg xmlns='))).toBeNull()
    expect(readType(head('GIF89a'))).toBeNull()
  })

  it('le lieu écrit dans une vidéo disparaît, sans que rien bouge', async () => {
    const box = (name: string, ...parts: Buffer[]) => {
      const data = Buffer.concat(parts), head = Buffer.alloc(8)
      head.writeUInt32BE(data.length + 8)
      head.write(name, 4, 'latin1')
      return Buffer.concat([head, data])
    }
    const file = Buffer.concat([box('ftyp', Buffer.from('mp42')), box('moov', box('mvhd', Buffer.alloc(20)), box('udta', box('\xA9xyz', Buffer.from('+48.8577+002.295/')))), box('mdat', Buffer.from('image'))])
    const path = join(await mkdtemp(join(tmpdir(), 'video-')), 'v.mp4')
    await writeFile(path, file)
    await dropVideoPlace(path)
    const after = await readFile(path)
    expect(after).toHaveLength(file.length)
    expect(after.toString('latin1')).not.toContain('48.8577')
    expect(after.subarray(-5).toString()).toBe('image')
  })

  it('un PDF simple passe, un PDF chiffré ou qui lance un programme non', () => {
    const pdf = (inside: string) => Buffer.from(`%PDF-1.7\n1 0 obj << ${inside} >> endobj\n%%EOF\n`, 'latin1')
    expect(isSafePdf(pdf('/Type /Catalog'))).toBe(true)
    for (const inside of ['/S /Launch', '/Encrypt 5 0 R', '/EmbeddedFile', '/AA << /O << /JS (x) >> >>', '/S /SubmitForm']) expect(isSafePdf(pdf(inside)), inside).toBe(false)
    expect(isSafePdf(Buffer.from('%PDF-1.7 coupé'))).toBe(false)
  })

  it('un PDF ne cache rien dans ses paquets d\'objets, et une image n\'y ressemble pas par hasard', () => {
    const danger = '5 0 << /S /JavaScript /JS (app.alert(1)) >>', plain = '5 0 << /Type /Outlines >>'
    const pdf = (dictionary: string, data: Buffer, before = '') => Buffer.concat([Buffer.from(`%PDF-1.7\n${before}2 0 obj << ${dictionary} >> stream\n`, 'latin1'), data, Buffer.from('\nendstream endobj\n%%EOF\n', 'latin1')])
    const deflated = deflateSync(danger), bare = '/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode', packed = `${bare} /Length ${deflated.length}`
    const glue = Buffer.concat([deflateSync(plain), deflated])
    const raw = (file: Buffer, from: string, to: string) => Buffer.from(file.toString('latin1').replace(from, to), 'latin1')
    expect(isSafePdf(pdf(`${bare} /Length ${deflateSync(plain).length}`, deflateSync(plain)))).toBe(true)
    expect(isSafePdf(pdf('/Subtype /Image /Filter /DCTDecode', Buffer.from('\xFF\xD8 /JS \x00\x12', 'latin1')))).toBe(true)
    expect(isSafePdf(pdf(`/Type/ObjStm/N 1/First 4/Filter[/FlateDecode]/Length ${deflateSync(plain).length}`, deflateSync(plain)))).toBe(true)
    // Lisible tel quel et une fois ouvert : seul le vrai emplacement du procédé dit ce qu'un lecteur verra
    const stored = deflateSync(danger, { level: 0 }), harmless = deflateSync(plain), size = `/Length ${harmless.length}`
    const hidden: [string, Buffer][] = [
      ['procédé dans un autre dictionnaire', pdf(`/Type /ObjStm /N 1 /First 4 /X << /Filter /FlateDecode >> ${size}`, harmless)],
      ['procédé comme valeur d\'un autre champ', pdf(`/Type /ObjStm /N 1 /First 4 /X /Filter /FlateDecode ${size}`, harmless)],
      ['phrase au milieu d\'un champ', pdf(`/Type /ObjStm /N (x) 1 /First 4 /Filter /FlateDecode ${size}`, harmless)],
      ['champ inconnu', pdf(`${bare} /X 1 ${size}`, harmless)],
      ['rangé sans être compressé', pdf(`${bare} /Length ${stored.length}`, stored)],
      ['compressé', pdf(packed, deflated)],
      ['dictionnaire très long', pdf(`${packed} /X (${'a'.repeat(9000)})`, deflated)],
      ['faux début d\'objet dans une phrase', pdf(`${packed} /X (endobj 3 0 obj)`, deflated)],
      ['faux début d\'objet dans un commentaire', pdf(`${packed} %endobj 3 0 obj\n`, deflated)],
      ['deux procédés', pdf('/Type /ObjStm /N 1 /First 4 /Filter [/FlateDecode /ASCIIHexDecode] /Length ' + deflateSync(Buffer.from(danger).toString('hex')).length, deflateSync(Buffer.from(danger).toString('hex')))],
      ['procédé inconnu', pdf('/Type /ObjStm /N 1 /First 4 /Filter /LZWDecode /Length ' + deflated.length, deflated)],
      ['sans son type', pdf('/N 1 /First 4 /Filter /FlateDecode /Length ' + deflated.length, deflated)],
      ['nom déguisé', pdf('/N 1 /F#69rst 4 /Filter /FlateDecode /Length ' + deflated.length, deflated)],
      ['fausse fin dans les données', pdf(packed, deflateSync(`${plain} endstream ${danger}`, { level: 0 }))],
      ['faux flux qui avale un objet', pdf('/Type /Catalog', Buffer.from('x'), `% stream\n1 0 obj << ${danger} >> endobj\n% endstream\n`)],
      ['parenthèses déguisées dans un nom', pdf(`/A#28 1 /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${deflated.length} /B#29 1`, deflated)],
      ['commentaire déguisé dans un nom', pdf(`/A#25 1 ${packed}`, deflated)],
      ['sans « endstream »', Buffer.concat([Buffer.from(`%PDF-1.7\n2 0 obj << ${packed} >> stream\n`, 'latin1'), deflated, Buffer.from('\n%%EOF', 'latin1')])],
      ['espaces NUL et saut de page', pdf('/Type\0/ObjStm\f/N 1\0/First 4\f/Filter\0[\f/FlateDecode\0/ASCIIHexDecode]', deflated)],
      ['objet caché dans une image, avec des espaces NUL', pdf('/Subtype /Image', Buffer.from(`\n7\x000\x00obj\f<< ${danger} >>`, 'latin1'))],
      ['mot « stream » sans dictionnaire', pdf('/Type /Catalog', Buffer.from('x'), 'stream\n1 0 obj << /Type /ObjStm >> endobj\nendstream\n')],
      ['mot « stream » dans une phrase', pdf('/Type /Catalog', Buffer.from('x'), '9 0 obj << /T (stream) >> endobj\n')],
      ['type écrit ailleurs', pdf('/Type 5 0 R /N 1 /Filter /FlateDecode', deflated)],
      ['longueur plus grande que le contenu', pdf('/Length 90000 /Subtype /Image', Buffer.from('x'))],
      ['deux paquets collés', pdf(`${bare} /Length ${glue.length}`, glue)],
      ['second paquet après la fin annoncée', pdf(`${bare} /Length ${deflateSync(plain).length}`, glue)],
      ['paquet sur la ligne de « stream »', raw(pdf(`${bare} /Length ${deflateSync(plain).length}`, deflateSync(plain)), 'stream\n', 'stream ')],
      ['retour chariot seul', raw(pdf(`${bare} /Length ${deflateSync(plain).length}`, deflateSync(plain)), 'stream\n', 'stream\r')],
      ['longueur écrite ailleurs', pdf(`${bare} /Length 9 0 R`, deflateSync(plain))],
      ['longueur écrite deux fois', pdf(`${bare} /Length ${deflateSync(plain).length} /Length 5`, deflateSync(plain))],
      ['longueur dans un autre dictionnaire', pdf(`${bare} /X << /Length ${deflateSync(plain).length} >> /Length 5`, deflateSync(plain))],
      ['sans longueur', pdf(bare, deflateSync(plain))],
      ['phrase jamais fermée', pdf(`${packed} /X (a`, deflated)],
    ]
    for (const [what, file] of hidden) expect(isSafePdf(file), what).toBe(false)
  })

  it('une limite par sorte de fichier, la même pour la page et le serveur', () => {
    const mb = (kind: keyof typeof FILE_RULES) => FILE_RULES[kind].max / 1024 / 1024
    expect(mb('IMAGE')).toBeLessThan(mb('AUDIO'))
    expect(mb('AUDIO')).toBeLessThan(mb('VIDEO'))
  })
})

describe('questions des plans', () => {
  const key = 'site:plan-naissance', schema = getBodySchema('SITE', key), problems = (prompts: unknown) => findProblems('SITE', key, schema.parse({ ...start.naissance, prompts }))
  const [first, ...rest] = start.naissance.prompts

  it('le brouillon de départ est complet ; un numéro est donné à une question neuve', () => {
    expect(problems(start.naissance.prompts)).toEqual([])
    const [added, other] = schema.parse({ ...start.naissance, prompts: [{ ...first, id: '' }, { ...first, id: '' }] }).prompts as { id: string }[]
    expect(added!.id).toMatch(/^[\da-f]{8}$/)
    expect(other!.id).not.toBe(added!.id)
  })
  it('deux questions au même numéro, ou un choix sans propositions : refusé', () => {
    expect(problems([first, { ...first, prompt: 'Une autre question' }, ...rest])).toEqual(['prompts'])
    expect(problems([{ ...first, format: 'one', choices: 'Une seule' }])).toEqual(['prompts'])
    expect(problems([{ ...first, format: 'many', choices: 'Une\nDeux' }])).toEqual([])
  })
})
