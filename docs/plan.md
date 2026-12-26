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
| 6B | Vrai prestataire de paiement : Stripe | E3 | En attente de l'enregistrement de l'entreprise |
| 7 | Programme : six modules, lecteur, ouverture, progression, médias locaux | E5 | Faite |
| 8 | Séances de groupe, rendez-vous individuels, messages chiffrés, changement de doula | E6, E7 | Faite |
| **9** | « Ma situation a changé », message de la semaine, application installable et notifications | E8, E9 | **Faite, à valider** |
| 10 | Contenus, articles et profils publics des doulas | E1, E5, E11 | À faire |
| 10B | Rémunération des doulas | E11 | À faire |
| 11 | Plans et rendez-vous médicaux | N1, N2 | À faire |
| 12 | Tests complets et sécurité | | À faire |
| 13 | Déploiement et vrai service vidéo, Bunny Stream : version 1.0 | | À faire |
| 14 | Version 1.1 : cercle, 3 h du matin, bien-être, cadeaux, anglais | N3 à N6 | À faire |

## Règles et décisions en attente

- **6B attend l'enregistrement de l'entreprise :** sans elle, pas de compte chez Stripe. Le paiement simulé reste en place, sur cette machine seulement.
- **6B :** ajouter Stripe dans `server/utils/payments/` et nulle part ailleurs, avec son domaine exact dans la CSP. Mêmes tests que le simulé.
- **6B :** faire valider la règle « compte supprimé avant la dernière échéance » ([points-juridiques.md](points-juridiques.md), question 5) et les taxes.
- **6B :** le reçu devient une facture une fois l'entreprise enregistrée. Un paiement reçu deux fois se rembourse chez le prestataire, pas dans l'application.
- **10B :** chaque vente garde déjà la doula de l'appel (`orders.call_doula_id`) et celle qui accompagne (`orders.doula_id`). Règle de calcul à décider.
- **8, décidé :** réponse sous 24 heures ouvrées, réservation fermée après deux absences. Les deux se changent dans « Réglages ».
- **9, à valider :** textes et lieux d'écoute par un soignant ; prélèvements pendant une pause par un juriste ; semaine 28 comme premier message.
- **9, à décider :** une pause ne prolonge pas la date de fin d'accès.
- **10 :** écrire et publier les messages de la semaine ([messages/a-ecrire.md](messages/a-ecrire.md)). D'ici là, aucun ne part sur un vrai site.
- **13 :** signer aussi les deux en-têtes de désinscription avec DKIM, et ne pas garder les adresses complètes dans le journal de Caddy. Essayer notifications et installation sur de vrais appareils.
- **8, à valider :** procédure « Demander de l'aide », durée de conservation des messages.
- **11 : un plan ou une note partagés visent une doula précise** (`shared_with_doula_id`) et ne suivent pas la cliente chez la suivante, comme les messages.
- **10 :** ajouter « Contenus » à l'espace administrateur : écrire les modules, envoyer les médias, inscrire la relecture. Les textes viennent de [modules/](modules/modele.md).
  Un vrai site neuf n'a aucun module : ils viennent aujourd'hui du jeu de test. L'accueil le supporte, `check:publication` le signale.
  D'ici là, un vrai module s'écrit en base par un développeur. Un texte corrigé après relecture doit perdre sa relecture.
- **10 :** Présenter chaque doula sur le site, avec son accord.
- **13 :** Bunny Stream, retenu dans [comparaison-video.md](comparaison-video.md). Le fournisseur local refuse de démarrer sur un vrai site.
- **12 :** les leurres de la réservation, à réexaminer ([securite.md](securite.md)).
