import { describe, expect, it } from 'vitest'
import { addNonce, buildCsp, isVideoPath } from '../../server/utils/security-headers'

describe('buildCsp', () => {
  it('n\'autorise aucun script sans nonce', () => {
    expect(buildCsp()).toContain('script-src \'none\'')
  })

  it('n\'autorise que les scripts portant le nonce de la page', () => {
    const csp = buildCsp({ nonce: 'abc' })
    expect(csp).toContain('script-src \'self\' \'nonce-abc\'')
    expect(csp).toContain('style-src \'self\' \'nonce-abc\'')
    expect(csp).toContain('frame-ancestors \'none\'')
    expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/)
  })
})

describe('addNonce', () => {
  it('marque les balises script et style, et elles seules', () => {
    expect(addNonce('<script src="/a.js"></script><style>a{}</style><scripted>', 'abc'))
      .toBe('<script nonce="abc" src="/a.js"></script><style nonce="abc">a{}</style><scripted>')
  })

  it('la zone de diffusion des vidéos n\'est permise que pour lire, et sur les pages qui lisent', () => {
    const csp = buildCsp({ nonce: 'abc', video: 'vz-essai.b-cdn.net' })
    expect(csp).toContain('media-src \'self\' https://vz-essai.b-cdn.net;')
    expect(csp.match(/b-cdn/g)).toHaveLength(1)
    for (const path of ['/espace/programme/x', '/admin/contenus', '/doula?x=1']) expect(isVideoPath(path), path).toBe(true)
    for (const path of ['/', '/reserver', '/administration', '/connexion']) expect(isVideoPath(path), path).toBe(false)
  })
})
