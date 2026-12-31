import type { PrismaClient } from '../../prisma/generated/client'
import { openMessage } from './message-crypto'
import { listCallQuestions, listPlans, listVisits } from './notebook-store'
import type { OpenSession } from './sessions'

const day = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null

/**
 * Toutes les données d'une mère, dans un objet lisible. Chaque champ est choisi : ni secret, ni identifiant
 * technique ou de paiement, ni nom d'une autre personne. Une nouvelle table qui la concerne s'ajoute ici et dans
 * deleteAccount() : tests/unit/personal-data.spec.ts le rappelle.
 */
export async function buildExport(db: PrismaClient, userId: string, sessions: OpenSession[]) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      email: true, firstName: true, locale: true, country: true, timezone: true, createdAt: true, termsVersion: true, termsAcceptedAt: true,
      journey: { select: { dueDate: true, birthDate: true, pausedAt: true, contactWanted: true } },
      messagePreference: { select: { choice: true, weekday: true, moment: true, lastSentAt: true } },
      pushSubscriptions: { orderBy: { createdAt: 'asc' }, select: { createdAt: true } },
      consents: { orderBy: { grantedAt: 'asc' }, select: { type: true, textVersion: true, grantedAt: true, withdrawnAt: true } },
      twoFactor: { select: { createdAt: true, recoveryCodes: { where: { usedAt: null }, select: { id: true } } } },
      orders: {
        orderBy: { createdAt: 'asc' },
        select: {
          createdAt: true, totalCents: true, currency: true, installmentCount: true, status: true,
          termsVersion: true, charterVersion: true, termsAcceptedAt: true, cardAcceptedAt: true, billingCountry: true, offer: { select: { slug: true } },
          payments: {
            orderBy: { installmentNumber: 'asc' },
            select: {
              installmentNumber: true, amountCents: true, currency: true, status: true, dueAt: true, paidAt: true,
              refunds: { orderBy: { createdAt: 'asc' }, select: { amountCents: true, currency: true, status: true, createdAt: true } },
              disputes: { orderBy: { createdAt: 'asc' }, select: { amountCents: true, currency: true, status: true, createdAt: true } },
            },
          },
        },
      },
      enrollments: {
        orderBy: { startsAt: 'asc' },
        select: {
          status: true, startsAt: true, endsAt: true, includedAppointments: true, offer: { select: { slug: true } }, cohort: { select: { name: true, sessions: { orderBy: { startsAt: 'asc' }, select: { startsAt: true, endsAt: true, status: true } } } },
          appointments: { orderBy: { startsAt: 'asc' }, select: { startsAt: true, endsAt: true, status: true } },
        },
      },
      moduleProgress: { orderBy: { createdAt: 'asc' }, select: { videoPositionSeconds: true, audioPositionSeconds: true, textPart: true, videoPositionAt: true, audioPositionAt: true, textPartAt: true, completedAt: true, module: { select: { slug: true } } } },
      roomMembers: { where: { joinedAt: { not: null } }, orderBy: { joinedAt: 'asc' }, select: { joinedAt: true, leftAt: true } },
      notebookShares: { orderBy: { grantedAt: 'asc' }, select: { planId: true, visitId: true, grantedAt: true, withdrawnAt: true } },
      conversation: { orderBy: { createdAt: 'asc' }, select: { id: true, motherId: true, doulaId: true, sealed: true, keyId: true, createdAt: true, editedAt: true, readAt: true, senderId: true } },
      messageShares: { orderBy: { grantedAt: 'asc' }, select: { grantedAt: true, withdrawnAt: true } },
      weeklyDeliveries: { orderBy: { createdAt: 'asc' }, select: { channel: true, status: true, sentAt: true, weeklyMessage: { select: { stage: true, week: true } } } },
    },
  })
  const plans = await listPlans(db, userId), visits = await listVisits(db, userId)
  const questions = await listCallQuestions(db, userId)
  const recordings = await db.recording.findMany({ where: { motherId: userId, expiresAt: { gt: new Date() } }, orderBy: { startedAt: 'asc' }, select: { id: true, state: true, consentedAt: true, textVersion: true, startedAt: true, endedAt: true, expiresAt: true, room: { select: { appointment: { select: { startsAt: true } } } } } })
  const sharesOf = (id: string) => user.notebookShares.filter(({ planId, visitId }) => id === (planId ?? visitId)).map(s => ({ accepteLe: s.grantedAt, retireLe: s.withdrawnAt }))
  const STATES = { answered: 'répondu', unsure: 'je ne sais pas encore', ask: 'à demander à mon équipe' }, QUESTIONS = { todo: 'pas encore posée', asked: 'posée', moved: 'reportée' }
  const calls = await db.discoveryCall.findMany({
    where: { OR: [{ userId }, { email: user.email, userId: null }] },
    orderBy: { startsAt: 'asc' },
    select: {
      firstName: true, email: true, phone: true, channel: true, timezone: true, createdAt: true, startsAt: true, endsAt: true, status: true, notSuitableAt: true, notSuitableNote: true,
      notices: { where: { party: 'GUEST', note: { not: null } }, select: { note: true } },
      proposals: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, expiresAt: true, status: true, priceCents: true, currency: true, installmentCount: true, offer: { select: { slug: true } } } },
    },
  })

  return {
    aPropos: {
      contenu: 'Toutes les données liées à votre compte YourFavoriteDoula.',
      creeLe: new Date(),
      lecture: 'Les heures sont en temps universel (UTC). Les montants sont en centimes.',
    },
    informations: { prenom: user.firstName, email: user.email, langue: user.locale, pays: user.country, fuseauHoraire: user.timezone, compteCreeLe: user.createdAt, versionDesTextesAcceptes: user.termsVersion, textesAcceptesLe: user.termsAcceptedAt },
    dates: user.journey && { datePrevue: day(user.journey.dueDate), dateDeNaissance: day(user.journey.birthDate), pauseDepuis: user.journey.pausedAt, contactAccepteEnPause: user.journey.pausedAt ? user.journey.contactWanted : null },
    accords: user.consents.map(c => ({ sujet: c.type, versionDuTexte: c.textVersion, donneLe: c.grantedAt, retireLe: c.withdrawnAt })),
    securite: {
      doubleAuthentificationDepuis: user.twoFactor?.createdAt ?? null,
      codesDeSecoursRestants: user.twoFactor?.recoveryCodes.length ?? 0,
      appareilsConnectes: sessions.map(({ device, seenAt }) => ({ type: device, derniereActivite: seenAt })),
    },
    commandes: user.orders.map(({ offer, payments, ...o }) => ({
      offre: offer.slug, creeLe: o.createdAt, total: o.totalCents, devise: o.currency, nombreDePaiements: o.installmentCount, statut: o.status,
      versionDesConditions: o.termsVersion, versionDeLaCharte: o.charterVersion, conditionsAccepteesLe: o.termsAcceptedAt, carteGardeeAccepteeLe: o.cardAcceptedAt, paysDeFacturation: o.billingCountry,
      paiements: payments.map(p => ({
        numero: p.installmentNumber, montant: p.amountCents, devise: p.currency, statut: p.status, prevuLe: p.dueAt, payeLe: p.paidAt,
        remboursements: p.refunds.map(r => ({ montant: r.amountCents, devise: r.currency, statut: r.status, creeLe: r.createdAt })),
        contestations: p.disputes.map(d => ({ montant: d.amountCents, devise: d.currency, statut: d.status, creeLe: d.createdAt })),
      })),
    })),
    acces: user.enrollments.map(e => ({
      offre: e.offer.slug, groupe: e.cohort?.name ?? null, statut: e.status, debut: e.startsAt, fin: e.endsAt, rendezVousAchetes: e.includedAppointments,
      seances: (e.cohort?.sessions ?? []).map(s => ({ debut: s.startsAt, fin: s.endsAt, statut: s.status })),
      rendezVous: e.appointments.map(a => ({ debut: a.startsAt, fin: a.endsAt, statut: a.status })),
    })),
    programme: user.moduleProgress.map(m => ({ module: m.module.slug, positionVideoSecondes: m.videoPositionSeconds, videoLe: m.videoPositionAt, positionAudioSecondes: m.audioPositionSeconds, audioLe: m.audioPositionAt, partieDuTexte: m.textPartAt ? m.textPart + 1 : null, texteLe: m.textPartAt, termineLe: m.completedAt })),
    plans: plans.map(p => ({
      plan: p.type === 'BIRTH' ? 'plan de naissance' : 'plan pour l\'après', modifieLe: p.updatedAt, partages: sharesOf(p.id),
      reponses: Object.values(p.answers).map(a => ({ theme: a.theme, question: a.prompt, versionDesQuestions: a.number, etat: STATES[a.state], choix: a.picks, texte: a.text, personnes: a.people.map(({ name, phone, role }) => ({ prenom: name, numero: phone, pour: role })), ecritLe: a.at })),
    })),
    rendezVousMedicaux: visits.map(({ body, ...v }) => ({
      type: body.kind, lieu: body.place, le: v.startsAt, fuseauHoraire: v.timezone, creeLe: v.createdAt, modifieLe: v.updatedAt, partages: sharesOf(v.id),
      questions: body.questions.map(({ text, state, answer }) => ({ question: text, etat: QUESTIONS[state], reponse: answer })), notes: body.notes, aFaire: body.tasks.map(({ text, done }) => ({ tache: text, faite: done })),
      rappel: v.reminder && { moyen: v.reminder, heuresAvant: v.reminderHours, prevuLe: v.remindAt, envoyeLe: v.remindedAt },
    })),
    questionsPourMesAppels: questions.map(q => ({ question: q.text, ecriteLe: q.createdAt, montreeLe: q.sharedAt, faiteLe: q.doneAt })),
    presenceAuxAppels: user.roomMembers.map(m => ({ arrivee: m.joinedAt, depart: m.leftAt })),
    enregistrementsDeMesAppels: recordings.map(r => ({ rendezVous: r.room.appointment?.startsAt ?? null, accordDonneLe: r.consentedAt, versionDuTexte: r.textVersion, debut: r.startedAt, fin: r.endedAt, effaceLe: r.expiresAt, fichier: r.state === 'READY' ? `/api/recordings/file?id=${r.id}&download=1` : null })),
    messages: user.conversation.map(m => ({ de: m.senderId === userId ? 'moi' : 'la doula', texte: openMessage(m), envoyeLe: m.createdAt, corrigeLe: m.editedAt, luLe: m.readAt })),
    anciensMessagesPartages: user.messageShares.map(s => ({ accepteLe: s.grantedAt, retireLe: s.withdrawnAt })),
    messageDeLaSemaine: user.messagePreference && { choix: user.messagePreference.choice, jour: user.messagePreference.weekday, moment: user.messagePreference.moment, dernierEnvoi: user.messagePreference.lastSentAt },
    appareilsAvecNotifications: user.pushSubscriptions.map(p => ({ depuis: p.createdAt })),
    messagesHebdomadaires: user.weeklyDeliveries.map(d => ({ periode: d.weeklyMessage?.stage ?? null, semaine: d.weeklyMessage?.week ?? null, canal: d.channel, statut: d.status, envoyeLe: d.sentAt })),
    appelsDecouverte: calls.map(c => ({ prenom: c.firstName, email: c.email, telephone: c.phone, moyen: c.channel, fuseauHoraire: c.timezone, reserveLe: c.createdAt, debut: c.startsAt, fin: c.endsAt, statut: c.status, formuleNonProposeeLe: c.notSuitableAt, noteDeLaDoula: c.notSuitableNote, motsDeLaDoula: c.notices.map(({ note }) => note),
      propositions: c.proposals.map(p => ({ offre: p.offer.slug, envoyeeLe: p.createdAt, valableJusquAu: p.expiresAt, statut: p.status, prix: p.priceCents, devise: p.currency, nombreDePaiements: p.installmentCount })),
    })),
  }
}
