import { describe, expect, it } from 'vitest'
import { getDevice } from '../../server/utils/sessions'
import { COUNTRIES, normalizeTimeZone } from '../../shared/utils/places'

describe('lieux', () => {
  it.each(['Europe/Paris', 'Africa/Porto-Novo', 'America/Argentina/Buenos_Aires', 'America/Port-au-Prince', 'Indian/Reunion', 'UTC'])('accepte %s', (zone) => {
    expect(normalizeTimeZone(zone)).toBeTruthy()
  })
  it.each(['', 'Paris', 'Europe/Pariss', '+02:00', 'UTC+2', 'GMT+1', '../../etc/passwd', 'Europe/Paris\n', 'Europe/Paris; DROP', 'constructor'])('refuse %j', (zone) => {
    expect(normalizeTimeZone(zone)).toBeNull()
  })
  it('ramène un ancien nom au nom de la liste', () => {
    expect(normalizeTimeZone('europe/paris')).toBe('Europe/Paris')
    expect(normalizeTimeZone(normalizeTimeZone('Asia/Kolkata')!)).toBe(normalizeTimeZone('Asia/Calcutta'))
  })
  it('249 pays, sans doublon, tous nommés', () => {
    const names = new Intl.DisplayNames('fr', { type: 'region' })
    expect(new Set(COUNTRIES).size).toBe(249)
    for (const code of COUNTRIES) expect(names.of(code)).not.toBe(code)
  })
})

it.each([
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Safari/604.1', 'iphone'],
  ['Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143 Mobile', 'android'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/146.0', 'windows'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', 'mac'],
  ['Mozilla/5.0 (X11; Linux x86_64) Chrome/143', 'linux'],
  ['<script>alert(1)</script>', 'other'],
  [undefined, 'other'],
])('appareil de %s : %s', (userAgent, device) => expect(getDevice(userAgent)).toBe(device))
