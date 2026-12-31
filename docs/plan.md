# Plan des étapes

Ce fichier fait foi pour le numéro, l'ordre et le contenu des étapes. Le [cahier des charges](cahier-des-charges.md) dit ce que fait chaque
fonction (E1 à E11, N1 à N6). Une étape commence seulement avec un accord, et s'arrête avec un compte rendu.

| Étape | Contenu | Références | État |
| --- | --- | --- | --- |
| 1 | Socle du projet | | Faite |
| 2 | Base de données | | Faite |
| 3A à 3F | Sécurité, design, récit de la façade, connexion, « Mon compte » | E4 | Faite |
| 4, 4B | Site public, signes d'alerte, https en test et WebKit | E1, E10 | Faite |
| 5 | Appel découverte | E2 | Faite |
| 5B | Administrateur et plusieurs doulas | E11 | Faite |
| 6A | Vente simulée : proposition après l'appel, paiement en une ou trois fois, accès, places d'un groupe, ventes et remboursements | E3 | Faite |
| 6B | Stripe en bac à sable : paiement, trois fois, événements, remboursements, contestations | E3 | Faite. Argent réel : après la liste « Passer en réel » |
| 7 | Programme : six modules, lecteur, ouverture, progression, médias locaux | E5 | Faite |
| 8 | Séances de groupe, rendez-vous individuels, messages chiffrés, changement de doula | E6, E7 | Faite |
| 9 | « Ma situation a changé », message de la semaine, application installable et notifications | E8, E9 | Faite |
| 10 | Contenus, relecture, articles, profils publics des doulas et avis | E1, E5, E11 | Faite |
| 10B | Rémunération des doulas | E11 | À faire |
| 11 | Mon carnet : plan de naissance, plan pour l'après, rendez-vous médicaux, partage avec la doula, impression | N1, N2 | Faite |
| 12 | Vérification complète, audit de sécurité, guide de tests, état avant déploiement | | Faite |
| **12B** | Refonte des espaces mère, doula, administrateur et relecteur ; compte gratuit ; e-mails, rappels et durée des appels modifiables ; recherche ; « Pour commencer » ([inventaire-ecrans.md](inventaire-ecrans.md)) | E4, E11 | **Faite, à valider** |
| **12C** | Appel confirmé par e-mail avant d'exister ; appels vidéo et audio dans le site ([appels-video.md](appels-video.md)) ; agenda, rappels, mot de la doula après un appel ; enregistrement prêt, éteint | E2, E6 | **Faite, à valider** |
| **13A** | Préparer la mise en ligne : Resend, installation de production, deux phases, suivi, sauvegardes, sécurité du serveur, répétition ([mise-en-ligne.md](mise-en-ligne.md)) | | **Faite, à valider** |
| 13B | Mise en ligne réelle, par vous, et essais sur de vrais téléphones | | À faire |
| 14 | Version 1.1 : cercle, 3 h du matin, bien-être, cadeaux, anglais | N3 à N6 | À faire |

## Règles et décisions en attente

- **Argent réel :** attend l'enregistrement de l'entreprise et la liste « Passer en réel » de [stripe.md](stripe.md). Le paiement simulé reste le choix par défaut sur cette machine.
- **Contestation :** l'accès reste ouvert tant qu'elle dure. Perdue, l'administrateur décide de le fermer ou non.
- **Avant l'argent réel :** faire valider la règle « compte supprimé avant la dernière échéance » ([points-juridiques.md](points-juridiques.md), question 5) et les taxes.
- Le reçu devient une facture une fois l'entreprise enregistrée. Un paiement reçu deux fois se rembourse chez le prestataire, pas dans l'application.
- **10B :** chaque vente garde déjà la doula de l'appel (`orders.call_doula_id`) et celle qui accompagne (`orders.doula_id`). Règle de calcul à décider.
- **8, décidé :** réponse sous 24 heures ouvrées, réservation fermée après deux absences. Les deux se changent dans « Réglages ».
- **9, à valider :** textes et lieux d'écoute par un soignant ; prélèvements pendant une pause par un juriste ; semaine 28 comme premier message.
- **9, décidé :** une pause prolonge la fin d'accès de sa durée exacte ; plusieurs pauses s'additionnent. L'e-mail reste le choix de départ du message de la semaine.
- **10 :** les contenus s'écrivent dans l'administration ([guide-administrateur.md](guide-administrateur.md)). Les modules et les messages de la semaine restent vides : ils viennent de vous.
- **10, à valider :** l'administrateur écrit tout sauf les profils ; une doula n'écrit que le sien. Les approbations d'une personne arrivée depuis moins d'un jour attendent.
- **13B :** vérifier que les deux en-têtes de désinscription sont signés avec DKIM par Resend. Essayer notifications et installation sur de vrais appareils.
- **8, à valider :** procédure « Demander de l'aide », durée de conservation des messages.
- **11, décidé :** un partage vise un seul élément et une seule doula. Il s'arrête dès que la doula change.
- **11, à valider :** les questions des deux plans et les idées de questions par un soignant ; l'accord « Mon carnet » et la durée de conservation par un juriste.
- **11 :** toutes les notifications disent maintenant « Vous avez un rappel dans YourFavoriteDoula », message de la semaine compris : le téléphone ne révèle pas laquelle est arrivée.
- **13A, décidé :** Bunny Stream est branché, éteint sans clés. L'envoi direct depuis le navigateur (« tus ») n'est pas fait : une vidéo passe par notre serveur.
- **13A, décidé :** en phase 2, le site reste derrière un mot de passe jusqu'à `yfd ouvrir`, qui exige le contrôle de publication.
- **12C, décidé :** un appel n'existe qu'après la confirmation de l'adresse. La confirmation ouvre aussi le compte gratuit.
- **12C, décidé :** le lien externe de la doula n'est plus qu'un secours, éteint au départ. Il est facultatif, à l'installation comme dans les réglages de la doula.
- **12C, à valider par un juriste :** l'enregistrement du son, son texte d'accord et les 30 jours ([dossier-juriste.md](dossier-juriste.md), partie 6). Il reste éteint d'ici là.
- **13A, décidé :** TURN chiffré n'est pas installé : LiveKit ne l'annonce que sur le port 443, pris par le site. Une seconde adresse IP le permettrait ([serveur.md](serveur.md)).
- **12B, décidé :** le relecteur et la date s'affichent aussi sous le message de la semaine et les questions du carnet, après une vraie relecture. Sans son accord : « une personne soignante ».
- **12B, à valider :** « vous » dans la connexion, les espaces et les e-mails ; « tu » sur les pages publiques et dans les contenus de santé.
- **12C, décidé :** la mère ne voit jamais « pas adapté ». Sa doula lui écrit un mot, aidée par un modèle. L'export montre ce que la doula a noté.
- **12, à valider par un juriste :** une pause courte ou répétée ne recule les échéances que de sa durée exacte.
- **13 :** tout ce qui bloque est dans [pret-pour-deploiement.md](pret-pour-deploiement.md).
