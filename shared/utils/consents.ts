/**
 * Version des textes d'accord affichés dans « Mon compte ». Si une phrase change dans i18n/locales, la version
 * change aussi : c'est la preuve de ce que la personne a lu. tests/unit/consents.spec.ts le vérifie.
 */
export const CONSENT_VERSIONS = { HEALTH_DATA: 'sante-4', MARKETING: 'informations-2', NOTEBOOK: 'carnet-3' } as const

/** À écrire pour confirmer la suppression du compte. */
export const DELETE_WORD = 'supprimer'
