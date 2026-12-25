# Points à faire valider par un juriste

Liste technique, établie à l'étape 2 (décembre 2026). Elle ne contient aucun avis juridique.
Elle complète la partie « Points à valider par un juriste » du [cahier des charges](cahier-des-charges.md).

## Ce qui reste après la suppression d'un compte

La commande est conservée, sans lien vers le compte ni le groupe. Il y reste :

- **Commande :** offre achetée, total, devise, nombre d'échéances, statut, version et date
  d'acceptation des conditions de vente, pays de facturation s'il est renseigné, dates de création et
  de modification, identifiants Stripe de la session de paiement et de l'abonnement.
- **Paiements :** numéro d'échéance, montant, devise, statut, date prévue, date de paiement,
  identifiants Stripe du paiement et de la facture.
- **Remboursements :** montant, devise, statut, dates, identifiant Stripe.

À savoir :

- Ces identifiants permettent de retrouver la personne dans Stripe. La commande n'est donc pas anonyme.
- L'offre achetée peut révéler une grossesse ou une naissance récente.

## Données ajoutées par la connexion (étape 3E)

- **Base :** secret chiffré de l'application de codes, empreintes des codes de secours et date de leur
  utilisation. Effacés avec le compte.
- **Redis :** empreinte de l'e-mail et de l'adresse IP pour les limites, 25 heures au plus ; sessions,
  90 jours au plus. Coupées à la suppression du compte.
- **Journal du serveur :** identifiant interne du compte et empreinte raccourcie de l'adresse IP, à chaque
  connexion. Ces lignes restent après la suppression du compte.
- **Cookies :** `__Host-session` et `__Host-login`, nécessaires à la connexion. Aucun suivi.

## Données ajoutées par « Mon compte » (étape 3F)

- **Accords :** type, version du texte, date d'accord et date de retrait. L'historique reste tant que le compte existe.
- **Retrait de l'accord de santé :** efface la date prévue, la date de naissance et les envois hebdomadaires. La
  date d'une pause reste, sans sa raison.
- **Redis :** type approximatif et dernière activité de chaque appareil, le temps de la session ; nouvelle adresse
  e-mail chiffrée, 10 minutes au plus.
- **Journal du serveur :** changement d'adresse, export et suppression, avec l'identifiant interne. Jamais un accord ni une date.
- **Export :** toutes les données de la mère, en JSON. N'y sont pas : les identifiants Stripe, les liens de visio,
  les secrets de connexion, le nom de la doula et le journal du serveur.

Les textes des deux accords et celui de la suppression, dans `i18n/locales/fr.json`, sont **À VALIDER**.

## Données ajoutées par l'appel découverte (étape 5)

- **Appel :** prénom, e-mail, façon de s'appeler, numéro si l'appel est par téléphone, fuseau horaire, date, heure et état
  (prévu, annulé, fait, absente). Aucune question de santé, aucun champ libre pour la mère. La doula de l'appel les voit. L'administrateur ne voit que le prénom, l'heure et l'état.
- **Messages :** type et date de chaque e-mail. Le mot de la doula, écrit en annulant, est effacé de la base une fois envoyé.
- **Lien personnel :** seule l'empreinte du jeton est gardée. Il ne marche plus après l'appel.
- **Redis :** empreinte de l'e-mail et de l'adresse IP pour les limites, 25 heures au plus ; heures déjà bloquées, sans nom ni e-mail.
- **Journal du serveur :** réservation, déplacement et annulation, avec l'empreinte raccourcie de l'adresse IP. Ni nom, ni e-mail, ni numéro.
- **Compte :** l'export contient les appels pris avec la même adresse. Supprimer le compte les efface ; un appel à venir est annulé
  et la doula est prévenue.
- **Suppression automatique :** proposée à **365 jours, À VALIDER par un juriste**. Elle reste **désactivée** tant que `callRetentionDays`, dans
  `i18n/contenus/fr.json` ou dans les réglages de l'administrateur, n'a pas de relecture notée. Elle ne touche que les appels terminés ou annulés dont l'adresse n'appartient à
  aucun compte. `pnpm calls:simulate` dit combien d'appels seraient effacés, sans rien effacer.

## Données ajoutées par l'administration (étape 5B)

- **Doula :** état (invitée, active, désactivée). Invitation : empreinte du jeton et date de fin, effacée dès l'usage. Une invitation annulée
  efface le compte s'il n'a jamais servi.
- **Doula désactivée :** son compte, ses appels passés et ses messages restent, pour l'historique.
- **Journal de l'administration :** identifiant interne de la personne, action, date, nombres et états. Ni nom, ni e-mail, ni donnée de santé. Il ne
  s'efface pas depuis l'application. **Durée À VALIDER.**
- **Réglages :** adresse de contact, délais, durée de conservation, nom et date de relecture du juriste. Remplir ces deux derniers champs
  démarre la suppression automatique des anciens appels.
- **Message « ta doula a changé » :** identifiants de la mère et de sa nouvelle doula, dates d'envoi. Effacé avec le compte de la mère.
- **Visible par l'administrateur :** prénom, heure et état des appels ; prénom et offre des clientes à confier. Ni e-mail, ni numéro, ni date de grossesse.
- **Changement de doula :** la nouvelle doula voit le prénom, le fuseau et les rendez-vous à venir. Jamais les anciens messages sans l'accord de la mère.

## Questions à poser

1. Peut-on conserver ces données après la suppression du compte, et combien de temps ?
2. Combien de temps garder un appel découverte (prénom, e-mail, numéro, date) qui n'a pas mené à un achat ? Valeur proposée : 365 jours.
3. La preuve des consentements est effacée avec le compte. Faut-il en garder une trace, et sous quelle forme ?
4. Que faire des données qui restent chez Stripe et dans les sauvegardes ?
5. Que se passe-t-il si une cliente supprime son compte avant la fin d'un paiement en trois fois ?
6. Le pays de facturation est facultatif. Est-il obligatoire pour la TVA ?
7. L'acceptation des conditions de vente est prouvée par leur version et une date. Est-ce suffisant ?
8. À la suppression du compte, toute la conversation disparaît, réponses de la doula comprises. Est-ce acceptable ?
9. Les plans, notes, messages et dates de grossesse sont-ils des données de santé qui imposent un
   hébergeur certifié HDS ou un chiffrement particulier ?
10. Combien de temps garder le journal des connexions, y compris après la suppression d'un compte ?
11. Les textes d'accord (santé, messages d'information) sont-ils suffisants ? Faut-il un lien vers la politique de confidentialité ?
12. L'export doit-il aussi contenir les identifiants Stripe et les lignes du journal ?
13. Après un retrait d'accord, peut-on garder les plans, notes et messages déjà écrits, qui peuvent parler de santé ?
14. Un appel découverte chez une doula peut laisser deviner une grossesse. Le prénom, l'e-mail et la date sont-ils des données de santé ?
15. Combien de temps garder le journal de l'administration et le compte d'une doula partie ?
16. Quel contrat lie l'entreprise à chaque doula pour les données des mères : salariée, sous-traitante ou responsable conjointe ?
17. Si l'entreprise est en Suisse : quelles règles suisses et européennes s'appliquent, et faut-il un représentant dans l'Union européenne ?
18. Peut-on confier une cliente à une autre doula sans lui demander son accord d'abord, en la prévenant par e-mail ?
