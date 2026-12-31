import { CONSENT_VERSIONS } from '../../shared/utils/consents'
import { db } from './factories'

/** L'accord « Mon carnet », sur le texte d'aujourd'hui. */
export const grantNotebook = (userId: string) => db.consent.create({ data: { userId, type: 'NOTEBOOK', textVersion: CONSENT_VERSIONS.NOTEBOOK, grantedAt: new Date() } })
