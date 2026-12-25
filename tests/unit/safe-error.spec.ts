import { describe, expect, it } from 'vitest'
import { getLogPath, makeErrorSafe, type ServerError } from '../../server/utils/safe-error'

const request = { method: 'POST', path: '/api/notes?token=secret-token' }

describe('makeErrorSafe', () => {
  it('retire les détails d\'une erreur inattendue, dans la réponse et dans le journal', () => {
    const cause = Object.assign(new Error('Échec pour claire@example.com'), { code: 'P2002' })
    const error: ServerError = Object.assign(new Error(cause.message, { cause }), {
      statusCode: 500,
      unhandled: true,
      data: { email: 'claire@example.com' },
    })

    const line = makeErrorSafe(error, request)

    expect(JSON.parse(line!)).toMatchObject({ statusCode: 500, method: 'POST', path: '/api/notes', name: 'Error', code: 'P2002' })
    expect(line).not.toContain('claire')
    expect(line).not.toContain('secret-token')
    expect(error).toMatchObject({ message: 'Server Error', unhandled: false, fatal: false })
    expect([error.data, error.cause, error.stack]).toEqual([undefined, undefined, undefined])
  })

  it('garde le message d\'une erreur 4xx prévue', () => {
    const error: ServerError = Object.assign(new Error('Créneau déjà pris'), { statusCode: 409 })

    expect(makeErrorSafe(error, request)).toBeNull()
    expect(error.message).toBe('Créneau déjà pris')
  })

  it('note une page introuvable en une ligne courte, sans pile d\'appels, et garde les vraies pannes en erreur', () => {
    for (const unhandled of [true, false]) {
      const error: ServerError = Object.assign(new Error('Page not found: /wp-admin?x=1'), { statusCode: 404, unhandled, fatal: unhandled })
      const line = JSON.parse(makeErrorSafe(error, { method: 'GET', path: '/wp-admin?x=1' })!)
      expect(Object.keys(line)).toEqual(['time', 'level', 'statusCode', 'method', 'path'])
      expect(line).toMatchObject({ level: 'info', statusCode: 404, path: '/wp-admin' })
      expect([error.unhandled, error.fatal]).toEqual([false, false])
    }
    expect(JSON.parse(makeErrorSafe(new Error('panne'), request)!).level).toBe('error')
  })
})

describe('getLogPath', () => {
  it.each([
    ['/a\u001b[31m\r\n/b\u0085\u2028', '/a[31m/b'],
    ['/a%1b%5B31m%0d%0Ab%C2%9b', '/a%5B31mb'],
    ['/x/claire@example.com/y', '/x/…/y'],
    ['/x/claire%40example.com', '/x/…'],
    [`/lien/${'aB3_-'.repeat(9)}`, '/lien/…'],
    ['/a#jeton', '/a'],
    [`/${'a/'.repeat(200)}`, `/${'a/'.repeat(200)}`.slice(0, 100)],
  ])('%j', (path, expected) => {
    expect(getLogPath(path)).toBe(expected)
  })
})
