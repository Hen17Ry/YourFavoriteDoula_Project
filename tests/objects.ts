import { randomUUID } from 'node:crypto'
import { emptyDraft } from '../shared/utils/notebook'

/**
 * Le même rôle, une autre personne : que se passe-t-il avec le numéro d'une donnée qui n'est pas à elle ?
 * Toute route qui reçoit un identifiant figure ici. tests/unit/rights.spec.ts refuse une route oubliée,
 * tests/e2e/objects.api.spec.ts essaie chaque ligne avec de vraies données, puis vérifie que rien n'a bougé.
 */
export type Thing = 'appointment' | 'message' | 'doula' | 'plan' | 'visit' | 'order' | 'payment' | 'enrollment' | 'call' | 'cohort' | 'session' | 'template' | 'exception' | 'offer'
  | 'profile' | 'version' | 'file' | 'comment' | 'article' | 'articleVersion' | 'articleFile' | 'articleComment' | 'device' | 'question' | 'recording'
export type Ids = Record<Thing, string>
export type Other = 'autre mère' | 'autre doula' | 'relecteur de l\'autre domaine'
type Attack = { by: Other, with: (id: Ids) => Record<string, unknown> }

/** Pas de propriétaire à comparer : la raison est écrite, et le test nommé la couvre. */
export const NO_OWNER = {
  token: 'Un jeton secret remplace le compte : attacks, booking, sales, pause et rights .api.spec.ts',
  module: 'Le même module pour toutes : le droit vient de l\'achat, program.api.spec.ts',
  public: 'Choix parmi ce qui est déjà public : booking.api.spec.ts',
} as const

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
const at = () => soon(4), asOf = () => new Date().toISOString(), text = 'Essai'
const mother = (pick: Attack['with']): Attack => ({ by: 'autre mère', with: pick })
const doula = (pick: Attack['with']): Attack => ({ by: 'autre doula', with: pick })
const reviewer = (pick: Attack['with']): Attack => ({ by: 'relecteur de l\'autre domaine', with: pick })
const visitBody = { kind: text, place: '', notes: '', questions: [], tasks: [] }

export const OBJECTS: Record<string, keyof typeof NO_OWNER | Attack[]> = {
  'POST /api/account/email/confirm': 'token',
  'POST /api/account/sessions/close': [mother(o => ({ id: o.device })), doula(o => ({ id: o.device }))],

  'POST /api/mother/agenda/cancel': [mother(o => ({ id: o.appointment }))],
  'POST /api/mother/agenda/move': [mother(o => ({ id: o.appointment, at: at() }))],
  'GET /api/mother/agenda/slots': [mother(o => ({ id: o.appointment }))],
  'GET /api/mother/room': [mother(o => ({ id: o.appointment })), mother(o => ({ id: o.call })), mother(o => ({ id: o.session }))],
  'POST /api/mother/room/enter': [mother(o => ({ id: o.appointment })), mother(o => ({ id: o.call })), mother(o => ({ id: o.session }))],
  'POST /api/mother/room/questions': [mother(o => ({ id: o.appointment, text, isShared: true }))],
  'PUT /api/mother/room/questions': [mother(o => ({ id: o.question, isDone: true }))],
  'POST /api/mother/room/recording': [mother(o => ({ id: o.appointment, action: 'stop' })), mother(o => ({ id: o.appointment, action: 'refuse' }))],
  'POST /api/mother/recordings/remove': [mother(o => ({ id: o.recording }))],
  'GET /api/recordings/file': [mother(o => ({ id: o.recording })), doula(o => ({ id: o.recording }))],
  'POST /api/mother/room/questions/remove': [mother(o => ({ id: o.question }))],
  'GET /api/mother/messages': [mother(o => ({ doula: o.doula })), mother(o => ({ before: o.message }))],
  'POST /api/mother/messages': [mother(o => ({ doulaId: o.doula, sendId: randomUUID(), text }))],
  'PUT /api/mother/messages': [mother(o => ({ id: o.message, text }))],
  'POST /api/mother/messages/read': [mother(o => ({ doulaId: o.doula, asOf: asOf() }))],
  'PUT /api/mother/messages/share': [mother(o => ({ doulaId: o.doula, on: true }))],
  'PUT /api/mother/notebook/answer': [mother(o => ({ type: 'BIRTH', promptId: 'presence', number: 1, rev: o.plan, draft: { ...emptyDraft(), text } }))],
  'POST /api/mother/notebook/remove': [mother(o => ({ kind: 'plan', id: o.plan })), mother(o => ({ kind: 'visit', id: o.visit }))],
  'PUT /api/mother/notebook/share': [mother(o => ({ kind: 'plan', id: o.plan, doulaId: o.doula, on: true })), mother(o => ({ kind: 'visit', id: o.visit, doulaId: o.doula, on: false }))],
  'GET /api/mother/notebook/sheet': [mother(o => ({ id: o.plan })), mother(o => ({ id: o.visit }))],
  'POST /api/mother/notebook/visits/carry': [mother(o => ({ id: o.visit, questions: [randomUUID()] }))],
  'GET /api/mother/notebook/visits/detail': [mother(o => ({ id: o.visit }))],
  'PUT /api/mother/notebook/visits': [mother(o => ({ id: o.visit, revision: randomUUID(), when: null, body: visitBody }))],
  'PUT /api/mother/notebook/visits/reminder': [mother(o => ({ id: o.visit, channel: 'EMAIL', hours: 24 }))],
  'POST /api/mother/purchases/card': [mother(o => ({ orderId: o.order }))],
  'POST /api/mother/purchases/pay': [mother(o => ({ paymentId: o.payment }))],
  'POST /api/mother/program/done': 'module',
  'PUT /api/mother/program/progress': 'module',
  'GET /api/program/captions': 'module',
  'GET /api/program/file': 'module',
  'GET /api/program/media': 'module',
  'GET /api/program/module': 'module',
  'GET /api/program/sheet': 'module',

  'POST /api/doula/agenda/cancel': [doula(o => ({ id: o.appointment }))],
  'GET /api/doula/room': [doula(o => ({ id: o.appointment })), doula(o => ({ id: o.call })), doula(o => ({ id: o.session }))],
  'POST /api/doula/room/enter': [doula(o => ({ id: o.appointment })), doula(o => ({ id: o.call })), doula(o => ({ id: o.session }))],
  'POST /api/doula/room/recording': [doula(o => ({ id: o.appointment, action: 'ask' })), doula(o => ({ id: o.appointment, action: 'stop' }))],
  'GET /api/doula/recordings': [doula(o => ({ id: o.enrollment }))],
  'POST /api/doula/room/end': [doula(o => ({ id: o.appointment }))],
  'POST /api/doula/room/guest': [doula(o => ({ id: o.appointment, identity: 'A'.repeat(16), action: 'remove' }))],
  'POST /api/doula/agenda/mark': [doula(o => ({ id: o.appointment, status: 'CANCELLED' }))],
  'POST /api/doula/agenda/move': [doula(o => ({ id: o.appointment, at: at() }))],
  'POST /api/doula/agenda/reopen': [doula(o => ({ id: o.enrollment }))],
  'GET /api/doula/agenda/slots': [doula(o => ({ id: o.appointment }))],
  'POST /api/doula/calendar/exceptions/remove': [doula(o => ({ id: o.exception }))],
  'POST /api/doula/calls/cancel': [doula(o => ({ id: o.call, note: '' }))],
  'POST /api/doula/calls/mark': [doula(o => ({ id: o.call, status: 'COMPLETED' }))],
  'POST /api/doula/calls/unsuitable': [doula(o => ({ id: o.call, on: true, reason: '', message: '', lead: null }))],
  'GET /api/doula/clients/detail': [doula(o => ({ id: o.enrollment }))],
  'GET /api/doula/clients/notebook': [doula(o => ({ id: o.enrollment }))],
  'GET /api/doula/cohorts/detail': [doula(o => ({ id: o.cohort }))],
  'POST /api/doula/messages': [doula(o => ({ id: o.enrollment, sendId: randomUUID(), text }))],
  'POST /api/doula/messages/read': [doula(o => ({ id: o.enrollment, asOf: asOf() }))],
  'POST /api/doula/messages/settle': [doula(o => ({ id: o.enrollment, asOf: asOf() }))],
  'PUT /api/doula/messages/templates': [doula(o => ({ id: o.template, title: text, body: text }))],
  'POST /api/doula/messages/templates/remove': [doula(o => ({ id: o.template }))],
  'GET /api/doula/messages/thread': [doula(o => ({ id: o.enrollment })), doula(o => ({ id: o.enrollment, old: '1' }))],
  'POST /api/doula/sales/send': [doula(o => ({ callId: o.call, offerId: o.offer, cohortId: null, installments: 1 }))],
  'POST /api/doula/sessions/cancel': [doula(o => ({ id: o.session }))],
  'POST /api/doula/sessions/move': [doula(o => ({ id: o.session, day: soon(9).slice(0, 10), minute: 600 }))],

  // Le profil d'une autre doula, puis un article, que seule l'administration écrit
  'GET /api/contents/detail': [doula(o => ({ id: o.profile })), doula(o => ({ id: o.article }))],
  'GET /api/contents/preview': [doula(o => ({ id: o.profile })), doula(o => ({ id: o.article })), reviewer(o => ({ id: o.article })), reviewer(o => ({ id: o.profile }))],
  'POST /api/contents/resolve': [doula(o => ({ id: o.comment, done: true })), doula(o => ({ id: o.articleComment, done: true }))],
  'POST /api/contents/restore': [doula(o => ({ id: o.profile, version: o.version })), doula(o => ({ id: o.article, version: o.articleVersion }))],
  'PUT /api/contents/save': [doula(o => ({ id: o.profile, revision: 0, body: {} })), doula(o => ({ id: o.article, revision: 0, body: {} }))],
  'POST /api/contents/submit': [doula(o => ({ id: o.profile })), doula(o => ({ id: o.article }))],
  'GET /api/contents/version': [doula(o => ({ id: o.profile, version: o.version })), doula(o => ({ id: o.article, version: o.articleVersion }))],
  'GET /api/contents/versions': [doula(o => ({ id: o.profile })), doula(o => ({ id: o.article }))],
  'POST /api/files/finish': [doula(o => ({ id: o.file })), doula(o => ({ id: o.articleFile }))],
  'PUT /api/files/part': [doula(o => ({ id: o.file, offset: '0' })), doula(o => ({ id: o.articleFile, offset: '0' }))],
  'GET /api/files/preview': [doula(o => ({ id: o.file })), doula(o => ({ id: o.articleFile })), reviewer(o => ({ id: o.articleFile })), reviewer(o => ({ id: o.file }))],
  'POST /api/files/start': [doula(o => ({ contentId: o.profile, kind: 'IMAGE', size: 100, label: 'x.jpg' })), doula(o => ({ contentId: o.article, kind: 'IMAGE', size: 100, label: 'x.jpg' }))],
  'GET /api/files/state': [doula(o => ({ id: o.file })), doula(o => ({ id: o.articleFile }))],
  'GET /api/reviewer/content': [reviewer(o => ({ id: o.article })), reviewer(o => ({ id: o.profile }))],
  'POST /api/reviewer/comments': [reviewer(o => ({ id: o.article, versionId: o.articleVersion, field: 'title', quote: '', text }))],
  'POST /api/reviewer/comments/remove': [reviewer(o => ({ id: o.articleComment }))],
  'POST /api/reviewer/decide': [reviewer(o => ({ id: o.article, versionId: o.articleVersion, decision: 'APPROVED', note: '' }))],

  'POST /api/auth/link': 'token',
  'POST /api/calls/book': 'public',
  'POST /api/mother/call/move': 'public',
  // Le numéro d'une demande gardée sous son propre compte : celui d'une autre répond « expired »
  'POST /api/mother/call/confirm': 'token',
  'GET /api/content/article': 'public',
  'POST /api/invitations/accept': 'token',
  'POST /api/messages/unsubscribe': 'token',
  'POST /api/sales/open': 'token',
  'POST /api/sales/start': 'token',
  'POST /api/sales/renew': 'token',
  'POST /api/test-payment/open': 'token',
  'POST /api/test-payment/act': 'token',
}

/** Ce qui, dans une route, annonce qu'elle reçoit de quoi désigner une donnée. */
export const TAKES_AN_ID = /z\.uuid|idSchema|pageIdSchema|subjectSchema|proposalSchema|answerSchema|visitSchema|reminderSchema|slugSchema|slug:|tokenSchema|\{16\}|\{43\}/
