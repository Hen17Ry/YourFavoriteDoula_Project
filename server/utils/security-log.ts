export type SecurityEvent
  = | 'login_requested' | 'login_email_failed' | 'login_succeeded' | 'login_failed' | 'login_blocked'
    | 'two_factor_succeeded' | 'two_factor_failed' | 'two_factor_blocked' | 'two_factor_enabled' | 'two_factor_reset'
    | 'two_factor_disabled' | 'recovery_code_used' | 'identity_confirmed' | 'identity_failed'
    | 'email_change_requested' | 'email_changed' | 'session_closed' | 'data_exported' | 'account_deleted'
    | 'limit_reached' | 'email_failed' | 'logout' | 'logout_all' | 'access_denied' | 'origin_refused'

interface Details {
  /** Identifiant interne, jamais l'e-mail. */
  userId?: string
  /** Empreinte raccourcie : relie deux événements, sans donner l'adresse. */
  ip?: string
  method?: 'link' | 'code' | 'totp' | 'recovery_code'
  reason?: string
  path?: string
}

/** Une ligne JSON par événement. Le type n'accepte ni e-mail, ni code, ni jeton. */
export function logSecurity(event: SecurityEvent, details: Details = {}): void {
  console.info(JSON.stringify({ time: new Date().toISOString(), level: 'security', event, ...details }))
}
