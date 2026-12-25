import { describe, expect, it } from 'vitest'
import { getReturnPath, getNextPath } from '../../shared/utils/paths'
import { getApiAccess } from '../../server/utils/access'
import { getClientIp, getIpGroup } from '../../server/utils/client-ip'
import { isOriginAllowed } from '../../server/utils/origin'

describe('getClientIp', () => {
  it('ignore X-Forwarded-For si la connexion ne vient pas d\'un proxy déclaré', () => {
    expect(getClientIp('203.0.113.9', '198.51.100.1', [])).toBe('203.0.113.9')
    expect(getClientIp('203.0.113.9', '198.51.100.1', ['127.0.0.1'])).toBe('203.0.113.9')
  })

  it('prend la dernière adresse ajoutée par le proxy, pas celle écrite par la visiteuse', () => {
    expect(getClientIp('127.0.0.1', '1.1.1.1, 198.51.100.1', ['127.0.0.1'])).toBe('198.51.100.1')
    expect(getClientIp('::ffff:127.0.0.1', '1.1.1.1, 198.51.100.1, 10.0.0.2', ['127.0.0.1', '10.0.0.2'])).toBe('198.51.100.1')
  })

  it('reste sur l\'adresse du proxy si l\'en-tête est absent ou faux', () => {
    expect(getClientIp('127.0.0.1', undefined, ['127.0.0.1'])).toBe('127.0.0.1')
    expect(getClientIp('127.0.0.1', '198.51.100.1, <script>', ['127.0.0.1'])).toBe('127.0.0.1')
    expect(getClientIp(undefined, '198.51.100.1', ['127.0.0.1'])).toBe('unknown')
  })

  it('compte une box IPv6 entière comme une seule adresse', () => {
    expect(getIpGroup('2001:db8:1:2:aaaa::1')).toBe(getIpGroup('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee'))
    expect(getIpGroup('2001:db8::1')).toBe('2001:db8:0:0')
    expect(getIpGroup('2001:db8:1:3::1')).not.toBe(getIpGroup('2001:db8:1:2::1'))
    expect(getIpGroup('198.51.100.1')).toBe('198.51.100.1')
  })
})

describe('isOriginAllowed', () => {
  const app = 'https://exemple.fr'
  it('laisse lire, et modifier depuis nos pages', () => {
    expect(isOriginAllowed('GET', { fetchSite: 'cross-site' }, app)).toBe(true)
    expect(isOriginAllowed('POST', { fetchSite: 'same-origin' }, app)).toBe(true)
    expect(isOriginAllowed('POST', { origin: app }, app)).toBe(true)
  })

  it.each([
    { fetchSite: 'cross-site' }, { fetchSite: 'same-site' }, { fetchSite: 'none' },
    { fetchSite: 'cross-site', origin: app },
    { origin: 'https://autre.fr' }, { origin: 'https://exemple.fr.autre.fr' }, { origin: 'http://exemple.fr' }, { origin: 'null' }, {},
  ])('refuse %o', (headers) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(isOriginAllowed(method, headers, app)).toBe(false)
  })
})

describe('getReturnPath', () => {
  it('accepte une page de son espace', () => {
    expect(getReturnPath('/espace/plans', 'MOTHER')).toBe('/espace/plans')
    expect(getReturnPath('/admin/doulas', 'ADMIN')).toBe('/admin/doulas')
    expect(getReturnPath('/doula/rendez-vous', 'ADMIN')).toBe('/admin')
    expect(getReturnPath('/admin/doulas', 'DOULA')).toBe('/doula')
    expect(getNextPath('verify', 'DOULA', '/doula/agenda')).toBe('/connexion/verification?retour=%2Fdoula%2Fagenda')
  })

  it.each([
    'https://autre.fr', '//autre.fr', '/\\autre.fr', '\\\\autre.fr', '/espace//autre.fr', '/espace/../doula', '/espace/%2e%2e/doula',
    '/espace?x=//autre.fr', '/espace#x', 'javascript:alert(1)', '/espace\n//autre.fr', '/espacer', '/doula', ' /espace', '', undefined, ['/espace'], { a: 1 },
    `/espace/${'a'.repeat(300)}`,
  ])('ramène %s à l\'accueil', (value) => {
    expect(getReturnPath(value, 'MOTHER')).toBe('/espace')
  })
})

describe('getApiAccess', () => {
  it('est privé par défaut, même avec une adresse déformée', () => {
    expect(getApiAccess('POST', '/api/auth/start')).toBe('public')
    expect(getApiAccess('POST', '/api/mfa/verify')).toBe('partial')
    for (const path of ['/api', '/api/inconnue', '/api/auth/start/', '/api//auth/start', '//api/auth/start', '/API/auth/start', '/api/health/../doula/overview']) {
      expect(getApiAccess('POST', path), path).toBe('full')
    }
    expect(getApiAccess('DELETE', '/api/health')).toBe('full')
    expect(getApiAccess('GET', '/connexion')).toBeNull()
  })
})
