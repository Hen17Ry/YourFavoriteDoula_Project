import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { AccountNoticeKind, AgendaNoticeKind, CallNoticeKind, SaleNoticeKind } from '../../prisma/generated/enums'
import { SENDS } from '../../server/utils/may-send'
import { buildSendsTable, WORDS } from '../sends'

async function readSources() {
  const files = [...(await readdir('server', { recursive: true })).map(file => `server/${file}`), ...(await readdir('worker')).map(file => `worker/${file}`)].filter(file => file.endsWith('.ts'))
  return Promise.all(files.map(async file => ({ file, text: await readFile(file, 'utf8') })))
}

describe('chaque envoi passe par maySend()', () => {
  it('chaque sorte de message de la base a sa ligne', () => {
    const kinds = [
      ...Object.keys(CallNoticeKind).map(kind => `call:${kind}`), ...Object.keys(AccountNoticeKind).map(kind => `account:${kind}`), ...Object.keys(SaleNoticeKind).map(kind => `sale:${kind}`),
      ...Object.keys(AgendaNoticeKind).flatMap(kind => [`appointment:${kind}`, `session:${kind}`])
        // Personne ne note les absences d'une séance de groupe : aucun mot ne part
        .filter(type => !['session:MISSED', 'session:HANDED_OVER'].includes(type)),
    ]
    expect(Object.keys(SENDS).filter(type => type.includes(':')).sort()).toEqual(kinds.sort())
    expect(Object.keys(SENDS).sort()).toEqual(Object.keys(WORDS).sort())
  })

  it('un seul fichier parle au serveur d\'e-mail, un seul au service de notification', async () => {
    const sources = await readSources(), using = (pattern: RegExp) => sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file).sort()
    expect(using(/nodemailer/)).toEqual(['server/utils/mail.ts'])
    expect(using(/\bsendMail\b/)).toEqual(['server/utils/mail.ts', 'server/utils/may-send.ts', 'server/utils/notify.ts', 'worker/index.ts'].filter(file => sources.some(source => source.file === file && /\bsendMail\b/.test(source.text))))
    expect(using(/signer\.authorize\(/)).toEqual(['server/utils/push.ts'])
    // Une autorisation ne se fabrique que là
    expect(using(/permits\.set\(/)).toEqual(['server/utils/may-send.ts'])
    // Tout ce qui envoie depuis la file scelle son e-mail avec la décision prise juste avant
    for (const name of ['call-notices', 'account-notices', 'agenda-notices', 'sale-notices', 'weekly']) {
      const { text } = sources.find(({ file }) => file === `server/utils/${name}.ts`)!
      for (const [, sent] of text.matchAll(/await send(?:\.mail)?\((\w+)/g)) expect(sent, name).toBe('seal')
      expect(text.indexOf('maySend(db'), name).toBeLessThan(text.search(/await send(?:\.mail)?\(/))
    }
  })

  it('docs/securite.md contient exactement ce tableau', async () => {
    expect(await readFile('docs/securite.md', 'utf8')).toContain(buildSendsTable())
  })
})
