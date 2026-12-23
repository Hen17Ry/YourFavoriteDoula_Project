import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
})

export type Env = z.infer<typeof envSchema>

/** Valide les variables sans jamais afficher leur valeur, qui peut contenir un secret. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source)
  if (result.success) return result.data

  const names = [...new Set(result.error.issues.map(issue => String(issue.path[0])))]
  const lines = names.map(name => `  - ${name} : ${source[name] ? 'format invalide' : 'manquante'}`)

  throw new Error([
    'Configuration incomplète, l\'application ne peut pas démarrer :',
    ...lines,
    'Vérifiez votre fichier .env en vous aidant de .env.example.',
  ].join('\n'))
}

let cachedEnv: Env | undefined

export function getEnv(): Env {
  cachedEnv ??= parseEnv(process.env)
  return cachedEnv
}
