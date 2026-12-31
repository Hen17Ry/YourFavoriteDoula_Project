import type { SendType } from '../server/utils/may-send'
import { SENDS } from '../server/utils/may-send'

/** Tous les envois, avec des mots simples. Source du tableau de docs/securite.md : tests/unit/may-send.spec.ts les compare. */
export const WORDS: Record<SendType, string> = {
  'login': 'Lien et code de connexion', 'signup': 'Lien et code pour confirmer un compte gratuit', 'identity': 'Code pour confirmer son identité', 'email-change': 'Lien vers une nouvelle adresse', 'security-notice': 'Changement de sécurité du compte',
  'invitation': 'Invitation d\'une doula, d\'un relecteur ou d\'un administrateur', 'access-ended': 'Accès fermé, à une doula', 'call-limit': 'Trop de réservations, à une doula', 'hour-freed': 'Heure libérée par une suppression de compte, à une doula',
  'call:BOOKED': 'Appel réservé', 'call:MOVED': 'Appel déplacé', 'call:CANCELLED': 'Appel annulé', 'call:EXISTING': 'Appel déjà prévu', 'call:REASSIGNED': 'Appel confié à une autre doula', 'call:HANDED_OVER': 'Appel retiré, à l\'ancienne doula',
  'call:DAY_BEFORE': 'Rappel d\'appel, la veille', 'call:HOUR_BEFORE': 'Rappel d\'appel, deux heures avant', 'call:SOON': 'Rappel d\'appel, dix minutes avant, sur le téléphone seulement', 'call:MISSED': 'Après une absence à l\'appel, sans reproche', 'call:FOLLOW_UP': 'Le mot de la doula après l\'appel',
  'account:DOULA_CHANGED': 'Une autre doula prend la suite', 'account:MESSAGE_WAITING': 'Un message t\'attend', 'account:WORK_GIVEN': 'Cliente confiée, à une doula', 'account:WORK_TAKEN': 'Cliente retirée, à une doula',
  'account:SALE_ATTENTION': 'Vente à traiter, à l\'administrateur', 'account:SALE_DISPUTED': 'Paiement contesté, à l\'administrateur', 'account:HELP_ASKED': 'Demande d\'aide, à l\'administrateur', 'account:CLIENT_PAUSED': 'Une cliente est en pause, à sa doula',
  'account:REVIEW_ASKED': 'Un texte à relire, aux relecteurs', 'account:REVIEW_DONE': 'Une relecture terminée, à l\'équipe', 'account:REVIEW_OLD': 'Relecture de plus d\'un an, aux relecteurs et aux administrateurs', 'account:REVIEWER_ADDED': 'Nouvelle personne invitée à relire, aux administrateurs', 'account:MAIL_LIMIT': 'Limite d\'envoi bientôt atteinte, aux administrateurs',
  'sale:PROPOSAL': 'Proposition', 'sale:WELCOME': 'Paiement confirmé, espace ouvert', 'sale:RECEIPT': 'Reçu', 'sale:REFUNDED': 'Remboursement', 'sale:PROBLEM': 'Paiement reçu, accès bloqué',
  'sale:INSTALLMENT_SOON': 'Prélèvement annoncé', 'sale:INSTALLMENT_FAILED': 'Prélèvement refusé', 'sale:INSTALLMENT_CONFIRM': 'Prélèvement à confirmer par la mère', 'sale:REMINDER_ONE': 'Premier rappel de paiement', 'sale:REMINDER_TWO': 'Second rappel de paiement', 'sale:SUSPENDED': 'Programme suspendu',
  'appointment:BOOKED': 'Rendez-vous réservé', 'appointment:MOVED': 'Rendez-vous déplacé', 'appointment:CANCELLED': 'Rendez-vous annulé', 'appointment:DAY_BEFORE': 'Rappel de rendez-vous, la veille', 'appointment:HOUR_BEFORE': 'Rappel de rendez-vous, deux heures avant', 'appointment:SOON': 'Rappel de rendez-vous, dix minutes avant, sur le téléphone seulement', 'appointment:MISSED': 'Après une absence à un rendez-vous, sans reproche', 'appointment:HANDED_OVER': 'Rendez-vous retiré, à l\'ancienne doula',
  'session:BOOKED': 'Séance de groupe ajoutée', 'session:MOVED': 'Séance de groupe déplacée', 'session:CANCELLED': 'Séance de groupe annulée', 'session:DAY_BEFORE': 'Rappel de séance, la veille', 'session:HOUR_BEFORE': 'Rappel de séance, deux heures avant', 'session:SOON': 'Rappel de séance, dix minutes avant, sur le téléphone seulement',
  'visit-reminder': 'Rappel qu\'elle a demandé, par e-mail ou notification, sans dire de quoi',
  'weekly': 'Message de la semaine, par e-mail ou notification, et invitation après la date prévue',
}
const EFFECT = { keep: 'part', stop: 'ne part pas', contact: 'part seulement si elle accepte d\'être contactée' }
export const buildSendsTable = () => [
  '| Envoi | Pendant une pause | Lien « Ma situation a changé » |', '| --- | --- | --- |',
  ...(Object.keys(SENDS) as SendType[]).map(type => `| ${WORDS[type]} (\`${type}\`) | ${EFFECT[SENDS[type].pause]} | ${SENDS[type].automatic ? 'oui' : 'non'} |`),
].join('\n')
