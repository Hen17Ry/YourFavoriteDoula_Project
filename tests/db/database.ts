/** Refuse toute base dont le nom ne finit pas par _test : les tests vident les tables. */
export function getTestDatabaseUrl(env: Record<string, string | undefined>): string {
  const url = env.TEST_DATABASE_URL
  if (!url) throw new Error('Tests refusés : TEST_DATABASE_URL est manquante dans .env.')

  const name = new URL(url).pathname.slice(1)
  if (!name.endsWith('_test')) {
    throw new Error('Tests refusés : le nom de la base doit finir par « _test ».')
  }
  return url
}

/** Refuse la base Redis numéro 0, celle du développement : les tests la vident. */
export function getTestRedisUrl(env: Record<string, string | undefined>): string {
  const url = env.TEST_REDIS_URL
  if (!url) throw new Error('Tests refusés : TEST_REDIS_URL est manquante dans .env.')
  if (!/^\/[1-9]\d*$/.test(new URL(url).pathname) || url === env.REDIS_URL) {
    throw new Error('Tests refusés : TEST_REDIS_URL doit finir par un numéro de base différent de 0.')
  }
  return url
}
