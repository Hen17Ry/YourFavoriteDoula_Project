import { createHash, createHmac, randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createLivekit, TOKEN_SECONDS } from '../../server/utils/rooms/livekit'
import { RoomsDown } from '../../server/utils/rooms/provider'
import { buildCsp, getPermissions } from '../../server/utils/security-headers'
import { formatLength, isRoomPath } from '../../shared/utils/rooms'

const apiKey = 'cle_unitaire', apiSecret = 'x'.repeat(40)
const rooms = createLivekit({ url: 'http://127.0.0.1:9', publicUrl: 'ws://127.0.0.1:9', apiKey, apiSecret, isLocal: true, recording: null })
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
/** Un jeton signé à la main, comme le ferait le service vidéo, ou une personne qui essaie de l'imiter. */
function sign(claims: object, secret = apiSecret) {
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
}

describe('le jeton d\'entrée', () => {
  const read = async (isDoula: boolean) => {
    const token = await rooms.makeToken({ room: 'salle', identity: 'numero', firstName: 'Nina', isDoula })
    const [head, body, signature] = token.split('.')
    expect(createHmac('sha256', apiSecret).update(`${head}.${body}`).digest('base64url')).toBe(signature)
    return JSON.parse(Buffer.from(body!, 'base64url').toString()) as { sub: string, name: string, exp: number, nbf?: number, iat?: number, video: Record<string, unknown> }
  }
  it('vaut pour une personne, une salle, deux minutes au plus', async () => {
    const claims = await read(false)
    expect(claims).toMatchObject({ sub: 'numero', name: 'Nina', video: { room: 'salle', roomJoin: true } })
    expect(claims.exp - Date.now() / 1000).toBeLessThanOrEqual(TOKEN_SECONDS + 1)
    expect(TOKEN_SECONDS).toBe(120)
  })
  it('le minimum de droits : la doula seule partage son écran, et personne n\'administre', async () => {
    const [mother, doula] = [await read(false), await read(true)]
    expect(mother.video.canPublishSources).toEqual(['microphone', 'camera'])
    expect(doula.video.canPublishSources).toEqual(['microphone', 'camera', 'screen_share', 'screen_share_audio'])
    for (const { video } of [mother, doula]) for (const right of ['roomAdmin', 'roomCreate', 'roomList', 'roomRecord', 'hidden', 'recorder', 'ingressAdmin', 'canUpdateOwnMetadata']) expect(video[right] ?? false, right).toBe(false)
  })
})

describe('les annonces', () => {
  const body = JSON.stringify({ event: 'participant_joined', id: randomUUID(), createdAt: '1893456000', room: { name: 'salle' }, participant: { identity: 'numero' } })
  const claims = (text: string, exp = Date.now() / 1000 + 60) => ({ iss: apiKey, exp: Math.floor(exp), sha256: createHash('sha256').update(text).digest('base64') })
  it('signature juste : lue', async () => {
    expect(await rooms.verifyEvent(body, sign(claims(body)))).toMatchObject({ type: 'joined', room: 'salle', identity: 'numero', at: new Date('2030-01-01T00:00:00Z') })
  })
  it('sans signature, fausse, périmée, d\'une autre clé, ou texte changé : refusée', async () => {
    for (const [name, signature, text] of [
      ['aucune', undefined, body], ['vide', '', body], ['n\'importe quoi', 'abc', body], ['autre secret', sign(claims(body), 'y'.repeat(40)), body],
      ['périmée', sign(claims(body, Date.now() / 1000 - 3600)), body], ['texte changé', sign(claims(body)), body.replace('numero', 'autre')],
      ['sans empreinte', sign({ iss: apiKey, exp: Math.floor(Date.now() / 1000) + 60 }), body], ['autre clé', sign({ ...claims(body), iss: 'autre' }), body],
      ['sans algorithme', `${encode({ alg: 'none' })}.${encode(claims(body))}.`, body],
    ] as const) expect(await rooms.verifyEvent(text, signature), name).toBeNull()
  })
  it('service injoignable : une erreur sans adresse ni détail', async () => {
    const error = await rooms.check().catch((error: unknown) => error)
    expect(error).toBeInstanceOf(RoomsDown)
    expect(String(error)).not.toMatch(/127|ECONN|cle_/)
  })
})

describe('caméra, micro et CSP', () => {
  const id = randomUUID()
  it('seulement sur la page d\'appel, et l\'écran seulement chez la doula', () => {
    for (const path of ['/', '/espace', '/doula', `/espace/rendez-vous/${id}`, '/espace/appel', '/espace/appel/', `/admin/appel/${id}`, `/x/espace/appel/${id}`, `/espace/appel/${id}/autre`]) {
      expect(isRoomPath(path), path).toBe(false)
      expect(getPermissions(path), path).toMatch(/camera=\(\), display-capture=\(\).*microphone=\(\)/)
    }
    expect(getPermissions(`/espace/appel/${id}`)).toMatch(/camera=\(self\), display-capture=\(\).*microphone=\(self\)/)
    expect(getPermissions(`/doula/appel/${id}`)).toMatch(/camera=\(self\), display-capture=\(self\).*microphone=\(self\)/)
    for (const path of [`/espace/appel/${id}`, `/doula/appel/${id}`]) expect(getPermissions(path)).toMatch(/geolocation=\(\).*payment=\(\)/)
  })
  it('une adresse exacte de plus, rien d\'autre', () => {
    const plain = buildCsp({ nonce: 'abc' }), open = buildCsp({ nonce: 'abc', room: 'wss://appels.example.com' })
    expect(open).toBe(plain.replace('connect-src \'self\'', 'connect-src \'self\' wss://appels.example.com https://appels.example.com'))
    expect(plain).not.toMatch(/ws:|wss:/)
  })
  it('les durées se lisent', () => expect([5, 60, 65, 90].map(formatLength)).toEqual(['5 min', '1 h', '1 h 05', '1 h 30']))
})
