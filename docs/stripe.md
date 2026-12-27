# Paiement avec Stripe

Étape 6B. Aujourd'hui : **bac à sable seulement, aucun argent réel.** Sources : documentation de Stripe lue le 27 décembre 2026.

- Version de l'API : `2026-12-16.endive`, figée dans `server/utils/payments/stripe.ts`.
- Bibliothèque officielle `stripe` 23.4.0, version exacte. Changer l'une ou l'autre demande de relancer `pnpm stripe:test`.

## Fonctionnement

1. La mère clique sur « Payer ». Le serveur lit le montant dans la proposition et ouvre une page de paiement chez Stripe.
2. Elle donne sa carte sur la page de Stripe. Notre serveur et notre base ne la voient jamais.
3. Stripe envoie un événement signé. La route `POST /api/payments/notification` vérifie la signature, note le numéro et répond.
4. Le worker relit l'état chez Stripe : montant, devise, référence et mode test. Puis `applyPayment()` ouvre l'accès.
5. La page de retour affiche « Paiement en cours de confirmation » jusque-là. Elle n'ouvre rien.

Un seul fichier appelle Stripe : `server/utils/payments/stripe.ts`. Un test le vérifie.

### Ce que Stripe reçoit

L'e-mail, le montant, la devise, un numéro de vente (`YFD-…`) et un numéro d'essai. Jamais un prénom, une date de terme, une offre,
un groupe ni un mot sur une grossesse. La mère donne sa carte, et parfois son nom et son pays, directement à Stripe.
Link, qui garde la carte pour d'autres sites, est désactivé. La conversion automatique de devise aussi (`adaptive_pricing`) : sans cela,
Stripe affiche le prix dans la monnaie du pays de la mère, et non les euros de sa proposition.

### En trois fois

- Une case à part demande l'accord pour garder la carte, avec les montants, les dates et le total. Sa date est dans `orders.card_accepted_at`.
- Le worker lance les échéances. Avant chaque débit, il cherche chez Stripe si ce prélèvement existe déjà : la clé d'idempotence de Stripe
  ne protège qu'un jour.
- La banque veut une confirmation : un e-mail part, et la mère paie elle-même depuis `/espace/achats`.
- Carte refusée ou expirée : deux rappels, puis suspension après 7 jours, comme à l'étape 6A.
- « Changer de carte » : une page de Stripe, sans débit. Une échéance en retard se paie d'abord ; sa carte sert ensuite aux suivantes.
- Tout est payé, remboursé ou supprimé : la carte, puis la cliente, sont effacées chez Stripe (`forgotten_cards`).

### Remboursements

Administrateur seulement, avec un nouveau code. Un remboursement total arrête les prélèvements tout de suite. L'accès se ferme quand Stripe
confirme. Une banque peut refuser un remboursement des jours plus tard : la vente revient alors « à traiter ».
Un remboursement fait directement chez Stripe est signalé, sans rien changer d'autre.

### Contestations

La banque reprend l'argent et laisse un délai pour répondre. L'administrateur reçoit un e-mail avec la date limite, et voit la contestation dans la
vente. La réponse se donne dans l'espace de Stripe, **sans rien sur la santé de la cliente**.

- Règle décidée : l'accès reste ouvert pendant la contestation. Perdue, l'administrateur est prévenu et décide seul de fermer l'accès
  ou non (`closeAfterDispute()`), avec un nouveau code et une trace dans l'historique. Aucune donnée n'est effacée. La cliente ne reçoit
  pas d'e-mail à la fermeture : à lui de la prévenir.
- Aucune autre échéance ne part tant que la contestation dure, ni après une contestation perdue. Gagnée : les échéances repartent avec une
  nouvelle annonce, sept jours plus tard au moins.
- Un paiement contesté ne se rembourse pas en plus : l'argent partirait deux fois.

### Événements suivis

| Événement | Ce que le site relit |
| --- | --- |
| `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` | La page de paiement ou de carte |
| `payment_intent.succeeded`, `payment_intent.payment_failed` | Un prélèvement automatique |
| `refund.created`, `refund.updated`, `refund.failed` | Un remboursement |
| `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed` | Une contestation |

Tout autre événement reçoit 200 et rien n'est gardé. L'ordre d'arrivée ne compte pas. Un événement manqué est retrouvé : chaque minute, les
pages ouvertes sont relues ; chaque heure, la liste des événements des trois derniers jours est comparée à la base.

## Lancer en local

Sans rien changer, le site utilise le paiement simulé, sans Internet. Pour le vrai bac à sable :

1. **Dans votre propre terminal, jamais dans une conversation**, créer un bac à sable : `stripe sandbox create --email votre-adresse`.
   La commande affiche des clés : ne les copiez que dans `.env`.
2. Dans `.env` : `PAYMENT_PROVIDER=stripe` et `STRIPE_SECRET_KEY=` suivi de la clé de test.
3. Dans un second terminal : `stripe listen --forward-to http://localhost:3000/api/payments/notification`. Elle affiche un secret
   `whsec_…` : le mettre dans `STRIPE_WEBHOOK_SECRET=`. Il reste le même d'une fois à l'autre.
4. Lancer `pnpm local`.
5. Dans un autre terminal : `pnpm stripe:test --events`.

Pour revenir au paiement simulé : enlever `PAYMENT_PROVIDER=stripe`.

### Bac à sable sans compte : ce qu'il faut savoir

| Sujet | Réponse |
| --- | --- |
| Durée de vie | 7 jours |
| Limites | 1 000 appels par clé sur 3 jours, 50 par seconde |
| Adresse e-mail | Demandée par la commande |
| Le garder | `stripe sandbox claim`, avant 7 jours, le rattache à un compte nouveau ou existant |
| Pays | La Suisse ne peut pas être choisie : l'option `--country` demande un compte déjà actif |
| Devise | EUR, demandée à chaque paiement |

### Clé restreinte

Le bac à sable sans compte donne déjà une clé restreinte. Elle n'a **pas** le droit de lire les contestations.
Pour un compte, créer une clé restreinte avec ces droits seulement : Checkout Sessions, PaymentIntents, SetupIntents,
Customers, PaymentMethods et Refunds en écriture ; Disputes et Events en lecture.

## Ce qui a été vérifié dans le vrai bac à sable

Le 27 décembre 2026, avec `pnpm stripe:test --events` et un parcours complet sur le site local :

- 149 € et 490 € en euros ; carte refusée, carte expirée, validation de la banque ;
- première échéance, échéance suivante débitée une seule fois, échéance refusée, échéance à confirmer ;
- carte changée, carte effacée ; remboursement partiel, total et trop grand ;
- événements signés, reçus et traités ; proposition, paiement, accès ouvert, remboursement, accès fermé.

**Pas vérifié :** la relecture d'une contestation par notre code (droit absent de la clé) ; une contestation gagnée ou perdue ; un remboursement
refusé par la banque des jours plus tard ; les débits à 30 et 60 jours en temps réel ; un webhook reçu sans `stripe listen`. Ces cas
sont testés avec un faux Stripe en mémoire, sauf le dernier.

## Cartes de test

Date dans le futur, code à trois chiffres au choix. **Jamais une vraie carte.**

| Carte | Résultat |
| --- | --- |
| 4242 4242 4242 4242 | Réussit |
| 4000 0000 0000 0002 | Refusée |
| 4000 0000 0000 0069 | Expirée |
| 4000 0027 6000 3184 | La banque demande toujours une validation |
| 4000 0000 0000 0341 | Se garde, puis chaque échéance est refusée |
| 4000 0000 0000 0259 | Payée, puis contestée |

## Pannes courantes

| Ce qu'on voit | Cause probable |
| --- | --- |
| Le site ne démarre pas et cite `REAL_PAYMENTS` | Une vraie clé est dans `.env` alors que les paiements réels sont désactivés. C'est voulu |
| Le site ne démarre pas et cite `PAYMENT_PROVIDER` | Le simulé ou le bac à sable est demandé sur un vrai site |
| « Paiement en cours de confirmation » ne finit pas | `stripe listen` ou `pnpm worker` est arrêté. Le worker rattrape en deux à trois minutes |
| La notification répond 400 | `STRIPE_WEBHOOK_SECRET` ne correspond pas, ou l'heure de la machine est fausse |
| Le journal montre `payment_check_failed` | Stripe ne répond pas, ou la clé est refusée. Le worker réessaie chaque minute |
| `payment_check_failed` revient chaque minute après une contestation | La clé n'a pas le droit « Disputes, lecture ». **En réel, ce droit est obligatoire :** sans lui, aucune alerte ne part |
| Le journal montre `payment_event_missed` | Des événements ne sont pas arrivés et viennent d'être retrouvés. Souvent : vérifier l'adresse du webhook |
| Le journal montre `payment_event_unknown` | Un remboursement ou une contestation d'un paiement que ce site ne connaît pas |

## Passer en réel

`pnpm check:publication` bloque la vente tant que cette liste n'est pas finie. Dans l'ordre :

- [ ] Entreprise enregistrée.
- [ ] Compte Stripe créé et vérifié dans le **bon pays**. Il ne change plus après l'activation. **Décision à prendre.**
- [ ] Nom sur le relevé bancaire neutre : jamais « doula », « grossesse » ni « bébé ».
- [ ] Textes légaux validés : conditions de vente, paiement en trois fois, rétractation, contestations, taxes, Stripe comme sous-traitant
      ([points-juridiques.md](points-juridiques.md)).
- [x] Règle d'accès pendant et après une contestation décidée (étape 11). À écrire dans les conditions de vente si le juriste le demande.
- [ ] Double authentification active sur le compte Stripe, et peu de personnes y ont accès.
- [ ] Clé réelle restreinte, écrite sur le serveur seulement, avec le droit « Disputes, lecture ». Essayer une contestation en bac à sable avec ce droit.
- [ ] Webhook de production vers `https://…/api/payments/notification`, version de l'API ci-dessus, événements du tableau seulement.
- [ ] `PAYMENT_PROVIDER=stripe` et `REAL_PAYMENTS=oui` sur le serveur.
- [ ] Un petit achat réel, puis son remboursement complet. La vente se débloque quand ce remboursement a réussi.
