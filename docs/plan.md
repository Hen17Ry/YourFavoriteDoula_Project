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
| **5B** | Administrateur et plusieurs doulas | E11 | **Faite, à valider** |
| 6A | Vente simulée : commande, accès, places d'un groupe, liste des ventes, sans vrai paiement | E3 | À faire |
| 6B | Vrai prestataire de paiement | E3 | À faire |
| 7 | Programme : modules et progression | E5 | À faire |
| 8 | Séances, rendez-vous et questions à la doula | E6, E7 | À faire |
| 9 | Messages de la semaine et pause du parcours | E8, E9 | À faire |
| 10 | Contenus, articles et profils publics des doulas | E1, E5, E11 | À faire |
| 11 | Plans et rendez-vous médicaux | N1, N2 | À faire |
| 12 | Tests complets et sécurité | | À faire |
| 13 | Déploiement : version 1.0 | | À faire |
| 14 | Version 1.1 : cercle, 3 h du matin, bien-être, cadeaux, anglais | N3 à N6 | À faire |

## Règles et décisions en attente

- **6A :** attribuer les places d'un groupe dans une transaction avec verrou, pour ne jamais dépasser la capacité.
- **6A :** une inscription porte toujours une doula : celle du groupe, ou celle choisie pour un suivi individuel.
- **6A :** la page d'accueil lit encore les prix dans `i18n/contenus/fr.json`. Les prendre dans les offres de la base.
- **6A :** ajouter « Ventes » à l'espace administrateur, entre « Groupes » et « Offres ».
- **6B :** régler le départ d'une cliente pendant un paiement en trois fois (`settlePendingInstallments()`).
- **8 : une nouvelle doula ne lit jamais les anciens messages sans l'accord de la mère.** Chaque message porte la doula à qui il a été écrit
  (`messages.doula_id`). La lecture filtre sur cette doula. L'accord se demande à la mère, jamais à l'ancienne doula ni à l'administrateur.
  Même règle pour un plan ou une note partagés : le partage vise une doula précise (`shared_with_doula_id`) et ne suit pas.
- **8 :** les rendez-vous utilisent le même calcul de créneaux et les mêmes rappels que les appels.
- **10 :** ajouter « Contenus » à l'espace administrateur. Présenter chaque doula sur le site, avec son accord.
- **12 :** les leurres de la réservation, à réexaminer ([securite.md](securite.md)).
- **Commissions des doulas :** pas encore placées dans une étape.
