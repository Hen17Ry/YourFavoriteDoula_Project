import { createPublicKey, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { isPushAddress, makePushSigner } from '../../server/utils/push'

describe('adresse de notification', () => {
  it('seulement les services des navigateurs', () => {
    for (const url of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://web.push.apple.com/abc', 'https://wns2-par02p.notify.windows.com/w/?token=abc']) expect(isPushAddress(url), url).toBe(true)
  })
  it.each([
    'http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://localhost:6380/', 'https://169.254.169.254/latest', 'https://fcm.googleapis.com.exemple.fr/x', 'https://fcm.googleapis.com:8443/x',
    'https://exemple.fr/?https://fcm.googleapis.com', 'https://moi:mdp@fcm.googleapis.com/x', 'https://push.apple.com.exemple.fr/x', 'https://xpush.apple.com/x', 'https://fcm.googleapis.com@exemple.fr/', 'file:///etc/passwd', 'x', `https://fcm.googleapis.com/${'a'.repeat(1000)}`,
  ])('refuse %s', url => expect(isPushAddress(url)).toBe(false))
})

it('la signature VAPID se vérifie avec la clé publique donnée au navigateur', () => {
  const { publicKey, authorize } = makePushSigner(Buffer.alloc(32, 9).toString('base64'), 'https://site.example')
  const point = Buffer.from(publicKey, 'base64url')
  expect(point).toHaveLength(65)
  const now = Date.UTC(2027, 0, 1), header = authorize('https://web.push.apple.com/secret', now)
  const [, head, body, signature, key] = header.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/)!
  expect(key).toBe(publicKey)
  const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') }
  expect(verify('sha256', Buffer.from(`${head}.${body}`), { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url'))).toBe(true)
  const claims = JSON.parse(Buffer.from(body!, 'base64url').toString())
  expect(claims).toEqual({ aud: 'https://web.push.apple.com', exp: now / 1000 + 12 * 3600, sub: 'https://site.example' })
  expect(authorize('https://web.push.apple.com/autre', now + 1000), 'gardée quelques heures').toBe(header)
})
