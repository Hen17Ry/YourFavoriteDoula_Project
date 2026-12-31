import { isIP } from 'node:net'
import { z } from 'zod'

const LOCAL_HOSTS = ['127.0.0.1', 'localhost']
/** Ce site tourne sur cette machine : seul endroit où le paiement simulé peut exister. */
export const isLocalSite = (appUrl: string) => LOCAL_HOSTS.includes(new URL(appUrl).hostname)
/** Le site d'essai en ligne, privé : essai.… Brouillons visibles et bac à sable de Stripe, jamais proposé aux moteurs. Caddy en garde la porte. */
export const isTrialSite = (appUrl: string) => new URL(appUrl).hostname.startsWith('essai.')
/** Là où l'on essaie : un brouillon s'y lit avant sa relecture. Jamais sur le site public. */
export const showsDrafts = (appUrl: string) => isLocalSite(appUrl) || isTrialSite(appUrl)
/** Clé de 32 octets, écrite en base64. */
const key = z.base64().refine(value => Buffer.from(value, 'base64').length === 32)

/** Une ligne laissée vide dans .env compte comme absente. */
const optional = <T extends z.ZodType>(schema: T) => z.union([z.literal('').transform(() => undefined), schema]).optional()
const isLiveKey = (value: string | undefined) => /^[a-z]+_live_/.test(value ?? '')

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  // https partout, sauf sur cette machine : les liens de connexion voyagent dans les e-mails.
  APP_URL: z.url({ protocol: /^https?$/ })
    .refine(value => new URL(value).protocol === 'https:' || LOCAL_HOSTS.includes(new URL(value).hostname))
    .transform(value => new URL(value).origin),
  /** « essai » sur le site privé, dont l'adresse commence par « essai. » ; vide partout ailleurs. Les deux vont ensemble. */
  SITE_STAGE: optional(z.enum(['essai'])),
  MAIL_URL: z.url({ protocol: /^smtps?$/ }),
  MAIL_FROM: z.string().min(3),
  /** « smtp » : MAIL_URL, donc Mailpit sur cette machine. « resend » : les vrais envois, avec les deux clés plus bas. */
  MAIL_PROVIDER: optional(z.enum(['smtp', 'resend'])).transform(value => value ?? 'smtp' as const),
  RESEND_API_KEY: optional(z.string().regex(/^re_\w{10,}$/)),
  RESEND_WEBHOOK_SECRET: optional(z.string().regex(/^whsec_[\w+/=]{16,}$/)),
  RESEND_FROM: optional(z.string().min(3)).transform(value => value ?? 'YourFavoriteDoula <bonjour@envoi.yourfavouritedoula.com>'),
  /** Limites du contrat chez le service d'envoi, pour prévenir avant de les atteindre. 0 : aucune. */
  MAIL_DAILY_LIMIT: optional(z.coerce.number().int().min(0)).transform(value => value ?? 100),
  MAIL_MONTHLY_LIMIT: optional(z.coerce.number().int().min(0)).transform(value => value ?? 3000),
  AUTH_KEY: key,
  TOTP_KEY: key,
  /** Chiffre les messages. Pour la changer : l'ancienne va dans MESSAGE_KEY_OLD, puis « pnpm messages:rekey ». */
  MESSAGE_KEY: key,
  MESSAGE_KEY_OLD: z.union([z.literal('').transform(() => undefined), key]).optional(),
  /** Signe les notifications. Vide : elles ne sont pas proposées. La changer coupe tous les appareils inscrits. */
  PUSH_KEY: z.union([z.literal('').transform(() => undefined), key]).optional(),
  /** Vide : le paiement simulé sur cette machine, aucun ailleurs. */
  PAYMENT_PROVIDER: optional(z.enum(['simulated', 'stripe', 'none'])),
  /** Clé secrète ou restreinte de Stripe. Celle d'un bac à sable contient « _test_ », une vraie « _live_ ». */
  STRIPE_SECRET_KEY: optional(z.string().regex(/^[a-z]{2,6}_(?:test|live)_\w{10,}$/)),
  STRIPE_WEBHOOK_SECRET: optional(z.string().regex(/^whsec_\w{10,}$/)),
  /** « oui » : de vrais paiements. À écrire seulement quand la liste « Passer en réel » de docs/stripe.md est terminée. */
  REAL_PAYMENTS: optional(z.enum(['oui', 'non'])).transform(value => value === 'oui'),
  /** « bunny » : les vidéos chez Bunny Stream, les audios et les fiches chez nous. Vide : les fichiers de cette machine, textes seulement ailleurs. */
  MEDIA_PROVIDER: optional(z.enum(['local', 'bunny', 'none'])),
  /** Bibliothèque de Bunny Stream : son numéro, sa clé, sa zone de diffusion (vz-….b-cdn.net) et la clé qui signe les adresses. */
  BUNNY_LIBRARY: optional(z.string().regex(/^\d{1,12}$/)),
  BUNNY_API_KEY: optional(z.string().regex(/^[\w-]{20,}$/)),
  BUNNY_HOST: optional(z.string().regex(/^[a-z0-9-]+\.b-cdn\.net$/)),
  BUNNY_TOKEN_KEY: optional(z.string().regex(/^[\w-]{20,}$/)),
  /** Service vidéo des appels, vu par ce serveur. Son administration n'est jamais exposée : docs/appels-video.md. */
  LIVEKIT_URL: optional(z.url({ protocol: /^https?$/ })).transform(value => value ?? 'http://127.0.0.1:7880'),
  /** La même chose, vue par un navigateur. Seul le chemin /rtc doit être joignable. */
  LIVEKIT_PUBLIC_URL: optional(z.url({ protocol: /^wss?$/ })).transform(value => (value ?? 'ws://127.0.0.1:7880').replace(/\/$/, '')),
  /** Créées par « pnpm video:keys ». Vides : pas d'appel dans le site. */
  LIVEKIT_API_KEY: optional(z.string().regex(/^\w{8,}$/)),
  LIVEKIT_API_SECRET: optional(z.string().regex(/^[\w-]{32,}$/)),
  /** Dossier commun avec le service d'enregistrement, et adresse où il dit s'il va bien. Vides : rien ne peut être enregistré. */
  RECORDING_DIR: optional(z.string().refine(value => !/(?:^|\/)(?:public|\.output)(?:\/|$)/.test(value))),
  RECORDING_HEALTH_URL: optional(z.url({ protocol: /^http$/ })),
  /** Fichiers envoyés depuis l'administration, et copie des numéros d'urgence. Hors du dossier public, compris dans la sauvegarde. */
  FILES_DIR: z.string().min(1).default('fichiers').refine(value => !/(?:^|\/)(?:public|\.output)(?:\/|$)/.test(value)),
  /** Suivi technique, posé par l'installation du serveur (docs/suivi.md). Vides sur une machine de développement. */
  GLITCHTIP_KEY: optional(z.string().regex(/^[0-9a-f]{32}\/\d{1,6}$/)),
  GLITCHTIP_HOST: optional(z.string().regex(/^[a-z0-9.-]+:\d{2,5}$/)),
  ALERTS_URL: optional(z.url({ protocol: /^http$/ })).transform(value => value?.replace(/\/$/, '')),
  STATUS_DIR: optional(z.string().min(1)),
  METRICS_PORT: optional(z.coerce.number().int().min(1024).max(65535)),
  TRUSTED_PROXIES: z.string().default('')
    .transform(value => value.split(',').map(ip => ip.trim()).filter(Boolean))
    .refine(ips => ips.every(ip => isIP(ip) > 0)),
}).refine(env => env.AUTH_KEY !== env.TOTP_KEY, { path: ['TOTP_KEY'] })
  .refine(env => ![env.AUTH_KEY, env.TOTP_KEY].includes(env.MESSAGE_KEY), { path: ['MESSAGE_KEY'] })
  .refine(env => !env.PUSH_KEY || ![env.AUTH_KEY, env.TOTP_KEY, env.MESSAGE_KEY].includes(env.PUSH_KEY), { path: ['PUSH_KEY'] })
  .refine(env => !env.GLITCHTIP_KEY || env.GLITCHTIP_HOST, { path: ['GLITCHTIP_HOST'] })
  .refine(env => env.MESSAGE_KEY_OLD !== env.MESSAGE_KEY, { path: ['MESSAGE_KEY_OLD'] })
  // Derrière un proxy non déclaré, toutes les visiteuses auraient la même adresse : une seule personne bloquerait la connexion de toutes
  .refine(env => env.TRUSTED_PROXIES.length > 0 || isLocalSite(env.APP_URL), { path: ['TRUSTED_PROXIES'] })
  // Le faux prestataire ne démarre jamais sur un vrai site : il donnerait des accès sans argent
  .refine(env => env.PAYMENT_PROVIDER !== 'simulated' || isLocalSite(env.APP_URL), { path: ['PAYMENT_PROVIDER'] })
  // Une vraie clé sans le réglage, ou le réglage sans vraie clé : rien ne démarre, même si Stripe n'est pas choisi
  .refine(env => isLiveKey(env.STRIPE_SECRET_KEY) === env.REAL_PAYMENTS, { path: ['REAL_PAYMENTS'] })
  .refine(env => env.PAYMENT_PROVIDER !== 'stripe' || env.STRIPE_SECRET_KEY, { path: ['STRIPE_SECRET_KEY'] })
  .refine(env => env.PAYMENT_PROVIDER !== 'stripe' || env.STRIPE_WEBHOOK_SECRET, { path: ['STRIPE_WEBHOOK_SECRET'] })
  // Le bac à sable accepte des cartes de test connues de tous : sur le site public, il donnerait lui aussi des accès sans argent
  .refine(env => env.PAYMENT_PROVIDER !== 'stripe' || env.REAL_PAYMENTS || showsDrafts(env.APP_URL), { path: ['PAYMENT_PROVIDER'] })
  .refine(env => (env.SITE_STAGE === 'essai') === isTrialSite(env.APP_URL), { path: ['SITE_STAGE'] })
  // Le site privé ne prend jamais d'argent réel
  .refine(env => !env.REAL_PAYMENTS || !isTrialSite(env.APP_URL), { path: ['REAL_PAYMENTS'] })
  .refine(env => env.MAIL_PROVIDER !== 'resend' || env.RESEND_API_KEY, { path: ['RESEND_API_KEY'] })
  // Sans elle, les refus et les plaintes seraient tous rejetés, et personne ne le saurait
  .refine(env => env.MAIL_PROVIDER !== 'resend' || env.RESEND_WEBHOOK_SECRET || isLocalSite(env.APP_URL), { path: ['RESEND_WEBHOOK_SECRET'] })
  .refine(env => Boolean(env.LIVEKIT_API_KEY) === Boolean(env.LIVEKIT_API_SECRET), { path: ['LIVEKIT_API_SECRET'] })
  .refine(env => Boolean(env.RECORDING_DIR) === Boolean(env.RECORDING_HEALTH_URL), { path: ['RECORDING_HEALTH_URL'] })
  // Hors de cette machine, un appel passe toujours par une connexion chiffrée
  .refine(env => !env.LIVEKIT_API_KEY || isLocalSite(env.APP_URL) || env.LIVEKIT_PUBLIC_URL.startsWith('wss:'), { path: ['LIVEKIT_PUBLIC_URL'] })
  // Les médias locaux non plus : ils ne sont ni protégés ni diffusés comme il faut
  .refine(env => env.MEDIA_PROVIDER !== 'local' || isLocalSite(env.APP_URL), { path: ['MEDIA_PROVIDER'] })
  .superRefine((env, context) => {
    if (env.MEDIA_PROVIDER !== 'bunny') return
    for (const name of ['BUNNY_LIBRARY', 'BUNNY_API_KEY', 'BUNNY_HOST', 'BUNNY_TOKEN_KEY'] as const) if (!env[name]) context.addIssue({ code: 'custom', path: [name] })
  })
  .transform(env => ({ ...env, isLocal: isLocalSite(env.APP_URL), PAYMENT_PROVIDER: env.PAYMENT_PROVIDER ?? (isLocalSite(env.APP_URL) ? 'simulated' as const : 'none' as const), MEDIA_PROVIDER: env.MEDIA_PROVIDER ?? (isLocalSite(env.APP_URL) ? 'local' as const : 'none' as const) }))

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
