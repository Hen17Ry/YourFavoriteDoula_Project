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
