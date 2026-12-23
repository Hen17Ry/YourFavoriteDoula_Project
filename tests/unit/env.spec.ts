import { describe, expect, it } from 'vitest'
import { parseEnv } from '../../server/utils/env'

const valid = {
  DATABASE_URL: 'postgresql://user:motdepasse@127.0.0.1:5433/base',
  REDIS_URL: 'redis://127.0.0.1:6380',
}

describe('parseEnv', () => {
  it('accepte une configuration complète', () => {
    expect(parseEnv(valid)).toEqual(valid)
  })

  it('nomme chaque variable manquante', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL : manquante[\s\S]*REDIS_URL : manquante/)
  })

  it('signale un format invalide sans afficher la valeur', () => {
    const parse = () => parseEnv({ ...valid, DATABASE_URL: 'mysql://user:motdepasse@hote/base' })

    expect(parse).toThrow(/DATABASE_URL : format invalide/)
    expect(parse).not.toThrow(/motdepasse/)
  })
})
