import { expect, it } from 'vitest'
import { getReadableAddress } from '../../server/utils/address'

it.each([
  ['/reserver?a=%C3%A9', null],
  ['/', null],
  ['/a%E0%A4b', '/ab'],
  ['/a?x=100%&y=%C3%A9', '/a?x=100&y=%C3%A9'],
  ['//evil.test/%E0', '/evil.test/'],
  ['/\\evil.test/%', '/evil.test/'],
  ['/%E0', '/'],
])('%s devient %s, toujours sur ce site', (path, expected) => {
  expect(getReadableAddress(path)).toBe(expected)
  if (expected) expect(getReadableAddress(expected)).toBeNull()
})
