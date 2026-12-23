import { describe, expect, it } from 'vitest'
import { makeErrorSafe, type ServerError } from '../../server/utils/safe-error'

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
})
