import { describe, expect, it } from 'vitest'
import { getHealthReport } from '../../server/utils/health'

const up = async () => 'PONG'
const down = async () => {
  throw new Error('connect ECONNREFUSED 127.0.0.1:6380')
}

describe('getHealthReport', () => {
  it('répond 200 quand tous les services répondent', async () => {
    const report = await getHealthReport({ postgresql: up, redis: up })

    expect(report).toEqual({ statusCode: 200, body: { status: 'ok' }, failed: [] })
  })

  it('répond 503 sans détail technique quand un service est en panne', async () => {
    const report = await getHealthReport({ postgresql: up, redis: down })

    expect(report.statusCode).toBe(503)
    expect(report.body).toEqual({ status: 'unavailable' })
    expect(report.failed).toEqual(['redis'])
  })

  it('répond 503 quand un service ne répond pas à temps', async () => {
    const never = () => new Promise(() => {})
    const report = await getHealthReport({ postgresql: never, redis: up }, 10)

    expect(report.statusCode).toBe(503)
    expect(report.failed).toEqual(['postgresql'])
  })
})
