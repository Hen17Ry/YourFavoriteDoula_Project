import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getReturnPath, getNextPath, keepReturn, RETURN_PAGES } from '../../shared/utils/paths'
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
    expect(getReturnPath('/espace/carnet/naissance', 'MOTHER')).toBe('/espace/carnet/naissance')
    expect(getReturnPath('/admin/doulas', 'ADMIN')).toBe('/admin/doulas')
    expect(getReturnPath('/doula/agenda', 'ADMIN')).toBe('/admin')
    expect(getReturnPath('/admin/doulas', 'DOULA')).toBe('/doula')
    expect(getNextPath('verify', 'DOULA', '/doula/agenda')).toBe('/connexion/verification?retour=%2Fdoula%2Fagenda')
  })

  it('garde l\'action demandée par un e-mail, et elle seule', () => {
    const id = '019470a0-0000-7000-8000-000000000001'
    for (const path of ['/espace/rendez-vous/appel?action=deplacer', '/espace/rendez-vous/appel?action=annuler', `/espace/rendez-vous?deplacer=${id}`, `/espace/rendez-vous?annuler=${id}`]) {
      expect(getReturnPath(path, 'MOTHER')).toBe(path)
      expect(getReturnPath(path, 'DOULA')).toBe('/doula')
      expect(keepReturn({ path: path.split('?')[0]!, fullPath: path })).toBe(path)
    }
    expect(getReturnPath(`/doula/agenda/appels?appel=${id}`, 'DOULA')).toBe(`/doula/agenda/appels?appel=${id}`)
    expect(getNextPath('verify', 'DOULA', `/doula/agenda?annuler=${id}`)).toBe(`/connexion/verification?retour=${encodeURIComponent(`/doula/agenda?annuler=${id}`)}`)
    // Une question inconnue se perd ; la page reste
    expect(keepReturn({ path: '/espace/achats', fullPath: '/espace/achats?x=//autre.fr' })).toBe('/espace/achats')
  })

  it('connaît chaque page privée, et aucune autre', () => {
    const pages = (folder: string) => readdirSync(`app/pages/${folder}`, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.vue'))
      .map(name => `/${name}`.replace('.vue', '').replace(/\/index$/, '').replaceAll(/\[\w+\]/g, ':id')).sort()
    for (const [role, folder] of [['MOTHER', 'espace'], ['DOULA', 'doula'], ['ADMIN', 'admin'], ['REVIEWER', 'relecture']] as const) expect([...RETURN_PAGES[role]].sort(), role).toEqual(pages(folder))
  })

  it.each([
    'https://autre.fr', '//autre.fr', '/\\autre.fr', '\\\\autre.fr', '/espace//autre.fr', '/espace/../doula', '/espace/%2e%2e/doula',
    '/espace?x=//autre.fr', '/espace/plans', '/espace/rendez-vous/appel?action=supprimer', '/espace/rendez-vous?annuler=1', '/espace/rendez-vous?annuler=019470a0-0000-7000-8000-000000000001&x=1', '/espace/rendez-vous/appel?action=annuler#x', '/espace#x', 'javascript:alert(1)', '/espace\n//autre.fr', '/espacer', '/doula', ' /espace', '', undefined, ['/espace'], { a: 1 },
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
