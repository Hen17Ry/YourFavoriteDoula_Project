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

## Questions à poser

1. Peut-on conserver ces données après la suppression du compte, et combien de temps ?
2. Combien de temps garder un appel découverte (prénom, e-mail, date) qui n'a pas mené à un achat ?
3. La preuve des consentements est effacée avec le compte. Faut-il en garder une trace, et sous quelle forme ?
4. Que faire des données qui restent chez Stripe et dans les sauvegardes ?
5. Que se passe-t-il si une cliente supprime son compte avant la fin d'un paiement en trois fois ?
6. Le pays de facturation est facultatif. Est-il obligatoire pour la TVA ?
7. L'acceptation des conditions de vente est prouvée par leur version et une date. Est-ce suffisant ?
8. À la suppression du compte, toute la conversation disparaît, réponses de la doula comprises. Est-ce acceptable ?
9. Les plans, notes, messages et dates de grossesse sont-ils des données de santé qui imposent un
   hébergeur certifié HDS ou un chiffrement particulier ?
10. Combien de temps garder le journal des connexions, y compris après la suppression d'un compte ?
