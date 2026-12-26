import type { PrismaClient } from '../../prisma/generated/client'
import { openMessage } from './message-crypto'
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
      email: true, firstName: true, locale: true, country: true, timezone: true, createdAt: true,
      journey: { select: { dueDate: true, birthDate: true, pausedAt: true, contactWanted: true } },
      messagePreference: { select: { choice: true, weekday: true, moment: true, lastSentAt: true } },
      pushSubscriptions: { orderBy: { createdAt: 'asc' }, select: { createdAt: true } },
      consents: { orderBy: { grantedAt: 'asc' }, select: { type: true, textVersion: true, grantedAt: true, withdrawnAt: true } },
      twoFactor: { select: { createdAt: true, recoveryCodes: { where: { usedAt: null }, select: { id: true } } } },
      orders: {
        orderBy: { createdAt: 'asc' },
        select: {
          createdAt: true, totalCents: true, currency: true, installmentCount: true, status: true,
          termsVersion: true, charterVersion: true, termsAcceptedAt: true, billingCountry: true, offer: { select: { slug: true } },
          payments: {
            orderBy: { installmentNumber: 'asc' },
            select: {
              installmentNumber: true, amountCents: true, currency: true, status: true, dueAt: true, paidAt: true,
              refunds: { orderBy: { createdAt: 'asc' }, select: { amountCents: true, currency: true, status: true, createdAt: true } },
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
      plans: { orderBy: { createdAt: 'asc' }, select: { type: true, content: true, sharedWithDoulaId: true, updatedAt: true } },
      medicalNotes: { orderBy: { createdAt: 'asc' }, select: { kind: true, body: true, visitAt: true, isDone: true, sharedWithDoulaId: true, createdAt: true } },
      conversation: { orderBy: { createdAt: 'asc' }, select: { id: true, motherId: true, doulaId: true, sealed: true, keyId: true, createdAt: true, editedAt: true, readAt: true, senderId: true } },
      messageShares: { orderBy: { grantedAt: 'asc' }, select: { grantedAt: true, withdrawnAt: true } },
      weeklyDeliveries: { orderBy: { createdAt: 'asc' }, select: { channel: true, status: true, sentAt: true, weeklyMessage: { select: { stage: true, week: true } } } },
    },
  })
  const calls = await db.discoveryCall.findMany({
    where: { OR: [{ userId }, { email: user.email, userId: null }] },
    orderBy: { startsAt: 'asc' },
    select: {
      firstName: true, email: true, phone: true, channel: true, timezone: true, createdAt: true, startsAt: true, endsAt: true, status: true,
      proposals: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, expiresAt: true, status: true, priceCents: true, currency: true, installmentCount: true, offer: { select: { slug: true } } } },
    },
  })

  return {
    aPropos: {
      contenu: 'Toutes les données liées à ton compte YourFavoriteDoula.',
      creeLe: new Date(),
      lecture: 'Les heures sont en temps universel (UTC). Les montants sont en centimes.',
    },
    informations: { prenom: user.firstName, email: user.email, langue: user.locale, pays: user.country, fuseauHoraire: user.timezone, compteCreeLe: user.createdAt },
    dates: user.journey && { datePrevue: day(user.journey.dueDate), dateDeNaissance: day(user.journey.birthDate), pauseDepuis: user.journey.pausedAt, contactAccepteEnPause: user.journey.pausedAt ? user.journey.contactWanted : null },
    accords: user.consents.map(c => ({ sujet: c.type, versionDuTexte: c.textVersion, donneLe: c.grantedAt, retireLe: c.withdrawnAt })),
    securite: {
      doubleAuthentificationDepuis: user.twoFactor?.createdAt ?? null,
      codesDeSecoursRestants: user.twoFactor?.recoveryCodes.length ?? 0,
      appareilsConnectes: sessions.map(({ device, seenAt }) => ({ type: device, derniereActivite: seenAt })),
    },
    commandes: user.orders.map(({ offer, payments, ...o }) => ({
      offre: offer.slug, creeLe: o.createdAt, total: o.totalCents, devise: o.currency, nombreDePaiements: o.installmentCount, statut: o.status,
      versionDesConditions: o.termsVersion, versionDeLaCharte: o.charterVersion, conditionsAccepteesLe: o.termsAcceptedAt, paysDeFacturation: o.billingCountry,
      paiements: payments.map(p => ({
        numero: p.installmentNumber, montant: p.amountCents, devise: p.currency, statut: p.status, prevuLe: p.dueAt, payeLe: p.paidAt,
        remboursements: p.refunds.map(r => ({ montant: r.amountCents, devise: r.currency, statut: r.status, creeLe: r.createdAt })),
      })),
    })),
    acces: user.enrollments.map(e => ({
      offre: e.offer.slug, groupe: e.cohort?.name ?? null, statut: e.status, debut: e.startsAt, fin: e.endsAt, rendezVousAchetes: e.includedAppointments,
      seances: (e.cohort?.sessions ?? []).map(s => ({ debut: s.startsAt, fin: s.endsAt, statut: s.status })),
      rendezVous: e.appointments.map(a => ({ debut: a.startsAt, fin: a.endsAt, statut: a.status })),
    })),
    programme: user.moduleProgress.map(m => ({ module: m.module.slug, positionVideoSecondes: m.videoPositionSeconds, videoLe: m.videoPositionAt, positionAudioSecondes: m.audioPositionSeconds, audioLe: m.audioPositionAt, partieDuTexte: m.textPartAt ? m.textPart + 1 : null, texteLe: m.textPartAt, termineLe: m.completedAt })),
    plans: user.plans.map(p => ({ type: p.type, contenu: p.content, partageAvecLaDoula: p.sharedWithDoulaId !== null, modifieLe: p.updatedAt })),
    notes: user.medicalNotes.map(n => ({ type: n.kind, texte: n.body, rendezVousLe: n.visitAt, faite: n.isDone, partageAvecLaDoula: n.sharedWithDoulaId !== null, creeLe: n.createdAt })),
    messages: user.conversation.map(m => ({ de: m.senderId === userId ? 'moi' : 'la doula', texte: openMessage(m), envoyeLe: m.createdAt, corrigeLe: m.editedAt, luLe: m.readAt })),
    anciensMessagesPartages: user.messageShares.map(s => ({ accepteLe: s.grantedAt, retireLe: s.withdrawnAt })),
    messageDeLaSemaine: user.messagePreference && { choix: user.messagePreference.choice, jour: user.messagePreference.weekday, moment: user.messagePreference.moment, dernierEnvoi: user.messagePreference.lastSentAt },
    appareilsAvecNotifications: user.pushSubscriptions.map(p => ({ depuis: p.createdAt })),
    messagesHebdomadaires: user.weeklyDeliveries.map(d => ({ periode: d.weeklyMessage?.stage ?? null, semaine: d.weeklyMessage?.week ?? null, canal: d.channel, statut: d.status, envoyeLe: d.sentAt })),
    appelsDecouverte: calls.map(c => ({ prenom: c.firstName, email: c.email, telephone: c.phone, moyen: c.channel, fuseauHoraire: c.timezone, reserveLe: c.createdAt, debut: c.startsAt, fin: c.endsAt, statut: c.status,
      propositions: c.proposals.map(p => ({ offre: p.offer.slug, envoyeeLe: p.createdAt, valableJusquAu: p.expiresAt, statut: p.status, prix: p.priceCents, devise: p.currency, nombreDePaiements: p.installmentCount })),
    })),
  }
}
