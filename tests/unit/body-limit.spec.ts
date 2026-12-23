import { describe, expect, it } from 'vitest'
import { checkBodySize, MAX_BODY_BYTES } from '../../server/utils/body-limit'

describe('checkBodySize', () => {
  it('accepte une requête sans corps ou à la limite exacte', () => {
    expect(checkBodySize({})).toBeNull()
    expect(checkBodySize({ contentLength: String(MAX_BODY_BYTES) })).toBeNull()
  })

  it('refuse un corps trop grand', () => {
    expect(checkBodySize({ contentLength: String(MAX_BODY_BYTES + 1) })).toBe(413)
  })

  it('refuse un corps dont la taille n\'est pas annoncée', () => {
    expect(checkBodySize({ transferEncoding: 'chunked' })).toBe(411)
  })
})
