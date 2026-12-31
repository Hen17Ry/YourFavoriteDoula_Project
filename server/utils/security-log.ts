import { countEvent } from './event-counts'

export type SecurityEvent
  = | 'signup_requested' | 'account_created' | 'login_requested' | 'login_email_failed' | 'login_succeeded' | 'login_failed' | 'login_blocked'
    | 'two_factor_succeeded' | 'two_factor_failed' | 'two_factor_blocked' | 'two_factor_enabled' | 'two_factor_reset'
    | 'two_factor_disabled' | 'recovery_code_used' | 'identity_confirmed' | 'identity_failed'
    | 'email_change_requested' | 'email_changed' | 'session_closed' | 'data_exported' | 'account_deleted'
    | 'limit_reached' | 'email_failed' | 'mail_event_refused' | 'logout' | 'logout_all' | 'access_denied' | 'origin_refused'
    | 'doula_invited' | 'invitation_cancelled' | 'invitation_accepted' | 'invitation_failed' | 'doula_disabled' | 'reviewer_invited' | 'reviewer_disabled' | 'content_published' | 'content_unpublished' | 'content_reviewed' | 'settings_changed'
    | 'payment_notification_refused' | 'payment_attention' | 'payment_check_failed' | 'payment_event_unknown' | 'payment_event_missed' | 'refund_requested' | 'sales_exported'
    | 'admin_created' | 'admin_disabled'
    | 'call_booked' | 'call_held' | 'call_moved' | 'call_cancelled' | 'call_reassigned' | 'call_trap' | 'call_cap_reached' | 'call_mail_failed' | 'calls_purged'
    | 'room_opened' | 'room_ended' | 'room_failed' | 'room_incident' | 'room_people_removed' | 'room_guest_removed' | 'room_event_refused' | 'recording_started' | 'recording_failed' | 'recording_removed'
    | 'appointment_booked' | 'appointment_moved' | 'appointment_cancelled' | 'session_moved' | 'session_cancelled' | 'messages_shared' | 'messages_unshared' | 'messages_purged' | 'help_asked' | 'notebook_shared' | 'notebook_unshared' | 'notebook_erased'

interface Details {
  /** Identifiant interne, jamais l'e-mail. */
  userId?: string
  /** Empreinte raccourcie : relie deux événements, sans donner l'adresse. */
  ip?: string
  method?: 'link' | 'code' | 'invitation' | 'totp' | 'recovery_code'
  reason?: string
  path?: string
  count?: number
}

/** Une ligne JSON par événement. Le type n'accepte ni e-mail, ni code, ni jeton. */
export function logSecurity(event: SecurityEvent, details: Details = {}): void {
  countEvent(event)
  console.info(JSON.stringify({ time: new Date().toISOString(), level: 'security', event, ...details }))
}
