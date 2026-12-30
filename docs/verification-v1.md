# La version 1.0 face au cahier des charges

Relevé du 29 décembre 2026 (étape 12). **Fait** : le code et un test existent. **Partiel** : il manque ce qui est écrit. **Absent** : rien n'existe.
« Fait » ne veut pas dire « prêt à ouvrir » : voir [pret-pour-deploiement.md](pret-pour-deploiement.md).

## Fonctions

| Réf. | Fonction | État | Preuve et manques |
| --- | --- | --- | --- |
| E1 | Site public | Fait | `public.spec.ts`, `contents.spec.ts`. Articles et profils : écrans prêts, contenus à écrire |
| E2 | Appel découverte | Fait | `booking.spec.ts`, `calls.spec.ts`. Aucun doublon, même avec cinq demandes en même temps |
| E3 | Paiement | Fait, sans argent réel | `sales.spec.ts`, `stripe.spec.ts`, bac à sable. Pas essayé : une contestation jusqu'à l'alerte |
| E4 | Compte et étape | Fait | Compte gratuit depuis l'étape 12B : `signup.api.spec.ts`. `account.spec.ts`, `privacy.api.spec.ts` |
| E5 | Programme | Partiel | `program.spec.ts`. Les six modules sont vides et le vrai service vidéo arrive à l'étape 13 |
| E6 | Séances et rendez-vous | Fait | `appointments.spec.ts`, `agenda.spec.ts`. Le solde baisse une seule fois |
| E7 | Questions à la doula | Fait | `messages.spec.ts`. « Ce n'est pas un service d'urgence » au-dessus de chaque champ |
| E8 | Message de la semaine | Partiel | `weekly.spec.ts`. L'envoi marche ; les 27 textes sont à écrire |
| E9 | Pause du parcours | Fait | `pause.spec.ts`, `pause-payments.spec.ts`, `may-send.spec.ts` |
| E10 | Signes d'alerte | Partiel | Page et liens testés. **Pas encore relue par un soignant**, comme le demande le critère |
| E11 | Espaces doula et administrateur | Fait | `admin.spec.ts`, `several-doulas.spec.ts`, `objects.api.spec.ts`. Rémunération des doulas : étape 10B |
| N1 | Plans | Fait | `notebook.spec.ts`. Le PDF vient de l'impression du navigateur. Les 15 minutes sont à mesurer avec de vraies personnes |
| N2 | Préparer mes rendez-vous | Fait | `notebook.spec.ts`. Les 10 secondes sont à mesurer de même |
| N3 à N6 | Cercle, 3 h du matin, bien-être, cadeaux | Absent | Prévu : version 1.1 |

## Les sept cas d'utilisation

| Cas | État | Remarque |
| --- | --- | --- |
| 1. Découvrir et acheter | Fait | Du premier appel à l'accès, paiement simulé et bac à sable |
| 2. Préparer l'après | Fait | |
| 3. Recevoir de l'aide sans la demander | Absent | N3, version 1.1 |
| 4. Se rassurer à 3 h du matin | Absent | N4, version 1.1 |
| 5. Dire que ça ne va pas | Absent | N5, version 1.1 |
| 6. Mettre le parcours en pause | Fait | |
| 7. Gérer l'activité | Fait | |

## Règles de développement et protection

| Règle | État | Preuve et manques |
| --- | --- | --- |
| Appel obligatoire avant l'achat, prix jamais choisi par la doula | Fait | `sales.spec.ts` |
| Accès seulement après la confirmation du prestataire, un seul achat par événement | Fait | `sales.api.spec.ts`, `stripe.spec.ts` |
| Échéances à 0, 30 et 60 jours, suspension après 7 jours et deux rappels | Fait | `sales.spec.ts`, horloge simulée |
| Droits vérifiés à chaque requête | Fait | `rights.api.spec.ts`, `objects.api.spec.ts` |
| Trois environnements séparés | Partiel | Développement, test et essai existent. Production : étape 13 |
| Accueil sous 500 Ko, textes contrastés | Fait | `weight.spec.ts` (450 Ko), contraste mesuré sur chaque page |
| Vidéos sous-titrées | Partiel | Le champ existe et la publication le contrôle. Aucune vraie vidéo |
| 1 000 comptes, 100 utilisatrices en même temps | **Non prouvé** | Essayé ici avec 314 comptes et 25 mères actives : aucun refus. À mesurer sur le vrai serveur |
| Redis vidé : rien de perdu, sauf les connexions | Fait | `mailer.spec.ts`, `outage.api.spec.ts` |
| Sauvegarde quotidienne, chiffrée, copiée ailleurs | Absent | Étape 13. La restauration, elle, est essayée |
| Erreurs signalées (Sentry), mise à jour automatique (GitHub Actions) | Absent | Étape 13. Un service de plus reçoit des données : à décider avec le juriste |
| Chaque contenu de santé affiche son relecteur et la date | Fait | Étape 12B : aussi sous le message de la semaine, les deux plans et les rendez-vous médicaux. Seulement après une vraie relecture, et le nom seulement avec son accord |
| Numéros d'urgence vérifiés tous les six mois | Partiel | Un rappel part après un an, pour tous les textes de santé. Six mois : à noter dans un agenda, ou à changer |
| Accord séparé pour la santé et pour la publicité, aucun outil statistique | Fait | `account.api.spec.ts`, `pages.spec.ts` |
| Export et suppression en libre-service | Fait | `privacy.api.spec.ts` |
| Double authentification de l'équipe | Fait | `auth.api.spec.ts` |

## Construit, mais pas écrit au cahier des charges

Demandé étape par étape. À garder ou à ajouter au cahier : c'est votre choix.

- Avis de clientes, avec la date de l'accord écrit.
- Rôle « relecteur », santé ou juridique, avec son propre espace.
- Réponses types de la doula et bouton « Demander de l'aide ».
- Référence de la cliente affichée sur les vidéos.
- Page des numéros d'urgence hors connexion, et lieux d'écoute après une perte.
- Prix, délais et durées modifiables dans « Réglages ».

## Ménage

- **Code mort :** dix éléments jamais utilisés, retirés. Aucun composant ni texte d'interface inutilisé.
- **Liens cassés :** aucun. `pages.spec.ts` ouvre chaque page de chaque rôle et suit chaque lien interne.
- **Textes d'exemple :** aucun « lorem ipsum ». Les textes « À VALIDER » sont listés dans « Avant de publier ».
- **Fichiers de démonstration :** `media-local/` est dans Git. Ils ne sont jamais servis hors de cette machine.
