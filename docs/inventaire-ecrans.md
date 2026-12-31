# Inventaire des écrans

État après l'étape 12C. Chaque écran a un but et une action principale. Quand rien n'est urgent, l'action principale peut être
de lire. Le menu de chaque espace est écrit dans `app/components/SpaceShell.vue`.

## Avant de se connecter

| Écran | But | Action principale |
| --- | --- | --- |
| `/connexion` | Entrer dans son espace | Recevoir mon code |
| `/inscription` (nouveau) | Ouvrir un compte gratuit de mère | Créer mon compte |
| `/connexion/code` | Écrire le code reçu | Entrer |
| `/connexion/lien` | Entrer depuis l'e-mail | Entrer |
| `/connexion/verification` | Code de l'application, ou code de secours | Vérifier |
| `/connexion/activation` | Protéger un accès de l'équipe | Activer |
| `/invitation` | Accepter une invitation | Créer mon accès |
| `/nouvelle-adresse` | Confirmer un changement d'e-mail | Confirmer |
| `/proposition` | Répondre à une proposition | Payer |
| `/reserver` | Choisir une heure, puis confirmer son adresse | Confirmer mon appel |
| `/mon-appel` | Adresse des anciens e-mails | Se connecter |
| `/arret-messages` | Arrêter un e-mail, sans se connecter | Arrêter |

Les autres pages publiques (`/`, `/doulas`, `/articles`, `/signes-alerte`, `/numeros`, pages juridiques) n'ont pas changé.

## Mère

| Écran | But | Action principale |
| --- | --- | --- |
| `/espace` | Où j'en suis, quoi faire maintenant | Change avec sa situation : réserver, voir ma proposition, commencer, rejoindre |
| `/espace/programme` | Les six étapes | Commencer ou reprendre l'étape |
| `/espace/programme/…` | Regarder, écouter ou lire une étape | J'ai fini cette étape |
| `/espace/rendez-vous` | Séances et rendez-vous avec sa doula | Rejoindre, ou réserver |
| `/espace/rendez-vous/medicaux` | Ses rendez-vous médicaux, à part | Ajouter un rendez-vous |
| `/espace/rendez-vous/appel` | Son appel découverte : le voir, le déplacer, l'annuler | Ouvrir la salle |
| `/espace/appel/…` (nouveau) | La salle : s'essayer, attendre, parler, puis la suite | Entrer avec la caméra |
| `/espace/messages` | Parler avec sa doula | Envoyer |
| `/espace/carnet` | Plan de naissance, plan pour l'après | Continuer le plan |
| `/espace/feuille/…` | Une feuille à imprimer | Imprimer |
| `/espace/compte` | Informations, dates, sécurité, données | Modifier |
| `/espace/achats` | Paiements et reçus | Payer une échéance refusée |
| `/espace/pause` | « Ma situation a changé » | Mettre en pause |
| `/espace/aide` (nouveau) | Comment ça marche | Lire |

En pause, `/espace` devient un écran sobre : ni chemin, ni semaine, ni programme, ni dessin.

## Doula

| Écran | But | Action principale |
| --- | --- | --- |
| `/doula` | Prochain rendez-vous, journée, choses à faire, mamans | Se préparer, ou ouvrir la salle |
| `/doula/agenda` | Rendez-vous et séances | Noter, déplacer |
| `/doula/appel/…` (nouveau) | La salle, avec ses mères | Entrer avec la caméra |
| `/doula/agenda/appels` | Appels découverte, et la suite à donner | Proposer une offre |
| `/doula/agenda/horaires` | Ses heures ouvertes, son lien de secours | Enregistrer |
| `/doula/mamans` | Les mères qu'elle suit | Ouvrir une fiche |
| `/doula/mamans/…` | Une mère : où elle en est, prochaine séance, partages, messages, résumé | Préparer la séance |
| `/doula/messages` | Qui attend une réponse | Répondre |
| `/doula/messages/reponses` (nouveau) | Ses réponses toutes prêtes | Ajouter une réponse |
| `/doula/groupes` (nouveau), `/doula/groupes/…` | Ses groupes et leurs séances | Déplacer une séance |
| `/doula/profil` | Son profil public | Envoyer en relecture |
| `/doula/programme` | Le programme, tel que les mères le voient | Lire |
| `/doula/compte`, `/doula/aide` (nouveau) | Compte, comment ça marche | Modifier, lire |
| `/doula/installation` | Premiers réglages | Ouvrir mes réservations |

## Administration

| Groupe | Écran | But | Action principale |
| --- | --- | --- | --- |
| | `/admin` | À traiter, quatre chiffres | Le bouton de chaque ligne |
| | `/admin/recherche` (nouveau) | Trouver une personne, un appel, un groupe, un texte | Ouvrir |
| Personnes | `/admin/mamans` (nouveau) | Toutes les mères, leur doula, leur formule | Voir la vente |
| Personnes | `/admin/doulas`, sa fiche, l'arrêt d'un accès | L'équipe | Inviter |
| Personnes | `/admin/doulas/relecteurs` | Les relecteurs | Inviter |
| Personnes | `/admin/appels` | Tous les appels découverte | Confier, annuler |
| Offre | `/admin/ventes`, une vente | Paiements et remboursements | Rembourser, rouvrir l'accès |
| Offre | `/admin/offres` | Prix et formules | Enregistrer |
| Offre | `/admin/programme`, une étape | Les six étapes | Modifier l'étape |
| Offre | `/admin/groupes` | Groupes et séances | Ouvrir un groupe |
| Site | `/admin/contenus`, un contenu, son aperçu | Articles, pages, questions, étapes | Envoyer en relecture, puis publier |
| Site | `/admin/avis` | Avis des mères | Enregistrer |
| Site | `/admin/publication` | Ce qui manque avant l'ouverture | Compléter |
| Site | `/admin/emails` (nouveau) | Textes des e-mails, délais des rappels | Enregistrer |
| Suivi | `/admin/service` (nouveau) | État du service | Lire |
| Suivi | `/admin/journal` | Qui a changé quoi | Lire |
| Suivi | `/admin/reglages` | Durée des appels, délais, contact, conservation, lien de secours, enregistrement (éteint) | Enregistrer |
| Plus | `/admin/compte`, `/admin/aide` (nouveau) | Compte, comment ça marche | Modifier, lire |

## Relecteur

| Écran | But | Action principale |
| --- | --- | --- |
| `/relecture` | À relire, déjà relu | Ouvrir un texte |
| `/relecture/…` | Lire, commenter, décider | Approuver, ou demander une correction |
| `/relecture/compte`, `/relecture/aide` (nouveau) | Compte, comment ça marche | Modifier, lire |

## Ancien écran, nouvel endroit

Une ancienne adresse renvoie seule vers la nouvelle : un favori ou un lien d'e-mail marche encore.

| Ancien écran | Nouvel endroit |
| --- | --- |
| `/espace/carnet/rendez-vous` | `/espace/rendez-vous/medicaux` |
| `/espace/carnet/rendez-vous/…` | `/espace/rendez-vous/medicaux/…` |
| `/doula/rendez-vous` | `/doula/agenda` |
| `/doula/appels` | `/doula/agenda/appels` |
| `/doula/disponibilites` | `/doula/agenda/horaires` |
| `/doula/clientes`, `/doula/clientes/…` | `/doula/mamans`, `/doula/mamans/…` |
| Groupes, en bas de « Mes clientes » | `/doula/groupes` |
| Réponses types, sous la conversation | `/doula/messages/reponses` |
| `/doula/carnet/…` | Même adresse, ouverte depuis la fiche, onglet « Partagé avec moi » |
| `/admin/relecteurs` | `/admin/doulas/relecteurs`, onglet de « Doulas et équipe » |
| « Avis » et « Avant de publier », dans le menu | Onglets de « Pages et articles » |
| « Modules », dans l'administration | « Programme », dans le groupe « Offre » |
| Mode nuit, en haut de la page | Menu de gauche, ou « Plus » sur téléphone |
| Se déconnecter, en haut de la page | Bas du menu, ou « Plus » sur téléphone |

Tous les autres écrans gardent leur adresse. Aucune fonction n'a été retirée.
