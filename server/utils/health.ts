export type HealthChecks = Record<string, () => Promise<unknown>>

export interface HealthReport {
  statusCode: 200 | 503
  body: { status: 'ok' | 'unavailable' }
  /** Noms des services en panne, pour les journaux du serveur uniquement. */
  failed: string[]
}

async function withTimeout(check: () => Promise<unknown>, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
  })

  try {
    await Promise.race([check(), timeout])
  }
  finally {
    clearTimeout(timer)
  }
}

export async function getHealthReport(checks: HealthChecks, timeoutMs = 2000): Promise<HealthReport> {
  const names = Object.keys(checks)
  const results = await Promise.allSettled(
    Object.values(checks).map(check => withTimeout(check, timeoutMs)),
  )
  const failed = names.filter((_, index) => results[index]?.status === 'rejected')

  return failed.length === 0
    ? { statusCode: 200, body: { status: 'ok' }, failed }
    : { statusCode: 503, body: { status: 'unavailable' }, failed }
}
