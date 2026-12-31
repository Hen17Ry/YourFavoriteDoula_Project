# Guide de tests manuels

Pour une personne seule, sur cet ordinateur, sans téléphone. Treize séances de 20 à 30 minutes, dans l'ordre d'une vraie histoire.
Les tests automatiques vérifient déjà les règles, les droits et les calculs. Ici, on vérifie ce que seul un œil humain peut juger : **est-ce clair, juste et doux ?**

- **Indispensables :** séances 1 à 13. **Facultatifs :** séance F.
- **À part :** Stripe (séance S) et ce qui demande un vrai téléphone (séance T, étape 13).

## Avant de commencer

### Démarrer

Dans un terminal, dans le dossier du projet :

1. `pnpm essai` : démarre la base, Redis, la boîte e-mail de test et les appels vidéo, puis ouvre le site sur une **base d'essai à part**. Votre base habituelle n'est jamais ouverte.
2. Attendre « Ready », puis ouvrir les adresses ci-dessous.

| Quoi | Adresse |
| --- | --- |
| Le site | http://127.0.0.1:3000 |
| Tous les e-mails envoyés (Mailpit) | http://127.0.0.1:8025 |

Pour arrêter : `Ctrl+C`. La prochaine fois, `pnpm essai` reprend où vous en étiez.

### Repartir de données propres

`Ctrl+C`, puis `pnpm essai --neuf`. Seule la base d'essai est effacée et refaite. `pnpm local` rouvre votre base habituelle, intacte.

### Les comptes

Aucun mot de passe. Sur `/connexion`, écrire l'adresse, puis ouvrir le lien reçu dans Mailpit.

| Adresse | Qui |
| --- | --- |
| `zoe@example.com`, `lea@example.com`, `nina@example.com` | Elles ont eu un appel hier avec Awa. Pas encore de compte |
| `claire@example.com` | Enceinte, dans le groupe d'Awa |
| `ines@example.com` | Après la naissance, cinq rendez-vous avec Awa |
| `julie@example.com` | En pause |
| `camille@example.com`, `lina@example.com` | Au Québec et à La Réunion |
| `doula@example.com` | Awa, doula |
| `maelle@example.com`, `noor@example.com` | Deux autres doulas, à installer |
| `admin@example.com` | Sofia, administratrice |

### Deux conseils

- **Deux personnes à la fois :** Firefox pour la mère, Chrome pour l'équipe. Safari n'existe pas sur cet ordinateur.
- **Codes de la doula et de l'administratrice :** utiliser KeePassXC, sans téléphone. Marche à suivre dans le [README](../README.md), « Activer la double authentification sans téléphone ». Après `--neuf`, il faut réactiver les codes.

### Signaler un problème

Copier ces quatre lignes :

```
Numéro du test :
Ce que j'ai fait :
Ce que j'ai vu :
Capture d'écran :
```

**Jamais de clé, de code à six chiffres, de code de secours ni de QR code** dans un message ou une capture. Un lien de connexion non plus.

---

## Séance 1. La visiteuse (20 min)

Firefox, sans compte.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 1.1 | Ouvrir le site et descendre lentement jusqu'en bas | L'histoire suit le défilement, sans saccade. Chaque texte se lit | |
| 1.2 | Chercher le prix du programme | Trouvé en deux clics au plus | |
| 1.3 | Dire à voix haute ce que propose le site | Une phrase suffit, sans hésiter | |
| 1.4 | Ouvrir « Signes d'alerte », choisir la Belgique, puis le Canada | Les numéros changent. La page dit clairement quoi faire | |
| 1.5 | Rétrécir la fenêtre au maximum | Rien ne dépasse, rien ne se chevauche | |
| 1.6 | Ouvrir une adresse au hasard, comme `/bonjour` | Un message simple, et un chemin pour revenir | |

## Séance 2. L'appel découverte (20 min)

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 2.1 | Réserver un appel en visio, avec `lucie@example.com`. S'arrêter à « Encore une étape » | L'écran dit que l'heure est gardée 15 minutes. Chez Awa, rien n'apparaît encore | |
| 2.2 | Lire l'e-mail dans Mailpit, puis coller le code | L'appel est confirmé, et l'espace de Lucie s'ouvre. Un second e-mail donne l'heure, juste | |
| 2.3 | Dans cet e-mail, « Ajouter à mon agenda », puis déplacer l'appel | Le titre est neutre. Après le déplacement, un seul e-mail part. Son fichier remplace l'ancien événement | |
| 2.4 | Annuler l'appel | Aucun reproche, on peut réserver à nouveau | |
| 2.5 | Réserver un appel par téléphone | On comprend qui appelle qui | |
| 2.6 | « Créer mon compte », avec `emma@example.com`. Lire l'e-mail, puis coller le code | Six chiffres collés d'un coup. L'espace gratuit propose un appel | |
| 2.7 | Recommencer avec `claire@example.com` | Le même écran. Seul l'e-mail dit qu'elle a déjà un compte | |
| 2.8 | Écrire un code faux, puis demander un nouveau code | On sait quoi faire à chaque fois | |

## Séance 3. Awa, la doula (30 min)

Chrome, `doula@example.com`.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 3.1 | Se connecter et activer les codes avec KeePassXC | Chaque étape se comprend sans aide | |
| 3.2 | Regarder « Aujourd'hui » | On voit en cinq secondes le prochain rendez-vous et ce qui attend un geste | |
| 3.3 | « Agenda », onglet des appels, « Voir » à côté de Zoé, « Fait ». Puis « Voir » à nouveau | « Et maintenant ? » : proposer une offre, ou « Ce n'est pas adapté » | |
| 3.4 | Proposer à Zoé l'accompagnement individuel, en trois fois | Le prix ne peut pas être changé. Les trois montants sont clairs | |
| 3.5 | Même chose pour Léa, en une fois, puis pour Nina, dans le groupe | Trois e-mails dans Mailpit | |
| 3.6 | « Agenda », onglet des horaires : fermer une journée, puis regarder `/reserver` dans Firefox | Ce jour a disparu | |

## Séance 4. Le paiement (30 min)

Firefox. Le paiement est simulé : aucune carte n'est demandée.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 4.1 | Ouvrir l'e-mail de Zoé, puis le lien de la proposition | Offre, prix, dates et doula se comprennent d'un coup d'œil | |
| 4.2 | Essayer de payer sans cocher les cases | On voit ce qui manque | |
| 4.3 | Payer, puis « Faire refuser la carte » | Rien n'est ouvert. Le message ne culpabilise pas | |
| 4.4 | Recommencer, puis « Réussir le paiement » | « C'est confirmé », et un reçu par e-mail | |
| 4.5 | « Me connecter » avec `zoe@example.com`, puis « Mes achats » (dans le menu, ou « Plus » sur téléphone) | Trois échéances, la première payée | |
| 4.6 | **L'achat au clavier :** ouvrir la proposition de Léa et payer sans toucher la souris (`Tab`, `Espace`, `Entrée`) | On voit toujours où l'on est. Rien n'est impossible | |
| 4.7 | Lire la case sur la carte gardée (Zoé) | On sait combien, et quand | |

## Séance 5. Le programme (20 min)

Firefox, `ines@example.com`.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 5.1 | Ouvrir « Mon programme », puis une étape | On sait quoi faire en premier | |
| 5.2 | Regarder un peu, passer à l'écoute, puis au texte | Simple. Chaque format garde sa place | |
| 5.3 | Fermer l'onglet, revenir | « Reprendre » ramène au même endroit | |
| 5.4 | « Mode nuit », dans une pièce sombre | Tout se lit, sans éblouir | |
| 5.5 | Marquer l'étape terminée, puis la rouvrir | Aucun retard, aucun reproche | |

## Séance 6. Rendez-vous et messages (30 min)

Inès dans Firefox, Awa dans Chrome.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 6.1 | Inès réserve un rendez-vous, le déplace, puis l'annule | Le nombre restant est juste à chaque fois | |
| 6.2 | Inès réserve à nouveau. Awa regarde son agenda | Même heure des deux côtés | |
| 6.3 | Inès écrit un message. Lire la phrase au-dessus du champ | On comprend que ce n'est pas un service d'urgence | |
| 6.4 | Awa répond | Le message arrive en moins de 20 secondes, sans recharger | |
| 6.5 | Awa ouvre « Inquiète pour une maman ? » | La marche à suivre est claire, même un jour difficile | |
| 6.6 | Claire regarde ses six séances | Dates et heures se lisent bien | |
| 6.7 | Awa ouvre la fiche d'Inès, puis lui envoie un résumé après une séance passée | Inès le lit dans ses messages | |

## Séance 7. Le carnet (30 min)

Firefox, `claire@example.com`.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 7.1 | « Mon carnet » : lire l'accord, puis commencer | L'accord se comprend du premier coup | |
| 7.2 | Remplir le plan de naissance | Moins de 15 minutes. Tout peut se passer | |
| 7.3 | Relire en imaginant une césarienne prévue, puis un biberon choisi | Aucun choix ne semble meilleur | |
| 7.4 | **Impression dans Firefox :** « Voir la feuille à imprimer », puis imprimer ou « Enregistrer en PDF », en A4 | Lisible à bout de bras, rien de coupé, une à deux pages | |
| 7.5 | « Rendez-vous », onglet « Avec mes soignants » : ajouter un rendez-vous médical et une question | Moins de 10 secondes pour la question | |
| 7.6 | Partager le plan avec Awa. Awa ouvre la fiche de Claire | Awa voit ce plan, et rien d'autre du carnet | |
| 7.7 | Arrêter le partage. Awa recharge | Awa ne voit plus rien | |
| 7.8 | « Effacer tout mon carnet », **sans confirmer** | Une copie est proposée avant. On mesure ce qu'on va perdre | |

## Séance 8. « Ma situation a changé » (30 min)

À lire lentement, en imaginant que vous venez de perdre votre bébé. Firefox, `claire@example.com`.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 8.1 | Trouver « Ma situation a changé » | Facile à trouver, sans attirer l'œil | |
| 8.2 | Lire la page sans confirmer | Aucune question, aucune phrase qui fait mal | |
| 8.3 | Tout mettre en pause | L'espace devient calme : ni image, ni semaine, ni bébé | |
| 8.4 | Visiter messages, rendez-vous, achats et compte | Le même calme partout | |
| 8.5 | Ouvrir les lieux d'écoute | Ils sont bien ceux du pays, et marqués « À VALIDER » | |
| 8.6 | Awa ouvre la fiche de Claire | « En pause », sans raison, avec une aide pour elle | |
| 8.7 | Claire reprend | Ce qui revient est annoncé avant. Les dates sont redemandées, vides | |

## Séance 9. L'administratrice (30 min)

Chrome, `admin@example.com`.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 9.1 | Lire « À traiter » | Chaque ligne dit le problème et porte son bouton | |
| 9.2 | « Avant de publier » | On sait ce qui manque et qui doit agir | |
| 9.3 | Écrire un message de la semaine, puis l'aperçu | Facile, sans aide | |
| 9.4 | Inviter une doula, `awa2@example.com`, et suivre son e-mail dans Firefox | Elle arrive jusqu'à son espace | |
| 9.5 | « Réglages » : lire chaque ligne | Chaque réglage se comprend seul | |
| 9.6 | Chercher un message ou une date de Claire | Introuvable, partout | |
| 9.7 | « E-mails et rappels » : changer une phrase, essayer d'y mettre un lien, puis revenir au texte de départ | Le lien est refusé, avec la raison | |
| 9.8 | « Rechercher » Claire, puis regarder l'adresse de la page | On la trouve. Son prénom n'est pas dans l'adresse | |
| 9.9 | Changer un prix, puis rouvrir la vente de Zoé | Son prix n'a pas bougé | |

## Séance 10. Le relecteur (20 min)

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 10.1 | Administratrice : « Doulas et équipe », onglet des relecteurs, inviter `soignant@example.com` pour la santé | L'e-mail arrive | |
| 10.2 | Administratrice : envoyer en relecture le texte de 9.3 | L'état change | |
| 10.3 | Relecteur, dans Firefox : ouvrir ce texte, commenter un passage, demander une correction | Il ne voit que des textes de santé | |
| 10.4 | Administratrice : lire la remarque et corriger | La remarque est au bon endroit | |
| 10.5 | Relecteur : approuver | Son nom et la date sont gardés. Une approbation de moins d'un jour doit attendre | |

Ce sont des essais : sur le vrai site, seule une vraie personne qualifiée approuve.

## Séance 11. Le remboursement (20 min)

Administratrice dans Chrome, Zoé dans Firefox.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 11.1 | « Ventes », ouvrir la vente de Zoé | Tout se lit : payé, prévu, remboursé | |
| 11.2 | Rembourser 20 € | Un code est demandé. L'accès de Zoé reste ouvert | |
| 11.3 | Rembourser le reste | Les autres échéances s'arrêtent, l'accès se ferme | |
| 11.4 | Zoé ouvre ses achats et son e-mail | Elle comprend ce qui s'est passé | |
| 11.5 | « Comptabilité », télécharger le relevé | Les montants sont justes, sans nom ni e-mail | |

## Séance 12. Le coup d'œil (20 min)

Une fenêtre large, puis très étroite. Ouvrir `docs/captures-12b/index.html` et `docs/captures-12c/index.html` à côté.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 12.1 | Entrer avec chaque compte et regarder l'accueil cinq secondes | On sait où l'on en est et quoi faire | |
| 12.2 | Trouver le programme, un message, un rendez-vous | Trois clics au plus | |
| 12.3 | « Comment ça marche », pour chaque rôle | Court, et les images ressemblent aux vrais écrans | |
| 12.4 | « Pour commencer » : faire une action, revenir, puis masquer la liste | La case se coche seule. La liste ne revient pas | |
| 12.5 | Aller partout avec `Tab` seulement | On voit toujours où l'on est | |

---

## Séance 13. L'appel vidéo, avec deux navigateurs (30 min)

Vous jouez les deux rôles, sur cet ordinateur. **Mettez un casque**, sinon le son revient en écho. Une seule caméra suffit : si le second navigateur ne peut pas l'ouvrir, entrez-y sans caméra.

1. Lancer `pnpm essai --appel`. Le terminal écrit l'heure d'un rendez-vous entre Inès et Awa, cinq minutes plus tard. La salle est déjà ouverte.
2. Firefox : `ines@example.com`. Chrome : `doula@example.com`, avec ses codes (voir « Deux conseils »).
3. Placer les deux fenêtres côte à côte.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| 13.1 | Inès : accueil, puis « Rejoindre le rendez-vous ». Toucher le bouton d'essai | Le navigateur demande la permission à ce moment, pas avant. On se voit, la barre du micro bouge | |
| 13.2 | Refuser la caméra dans Firefox, puis recommencer | L'écran explique comment l'autoriser, avec des mots simples | |
| 13.3 | Inès entre la première | Un écran calme dit qu'elle attend sa doula. Rien ne presse | |
| 13.4 | Awa : « Ouvrir la salle », entrer avec la caméra | Inès entre toute seule. Chacune voit et entend l'autre | |
| 13.5 | Couper le micro, la caméra, puis « Audio seul » | On comprend l'état de chaque bouton sans réfléchir | |
| 13.6 | Inès ajoute deux questions et n'en partage qu'une | Awa ne voit que celle-là | |
| 13.7 | S'écrire dans « Écrire » | Le message arrive tout de suite | |
| 13.8 | Recharger la page d'Inès | Elle revient à sa place en quelques secondes | |
| 13.9 | Dans un autre terminal : `docker compose stop livekit`. Regarder, puis `docker compose start livekit` | L'écran dit ce qui se passe. Le reste du site marche. L'appel reprend, ou « Réessayer » suffit | |
| 13.10 | Awa : « Quitter », puis « Terminer pour toutes » | Awa arrive à la suite à donner. Inès voit que c'est fini, sans question gênante | |
| 13.11 | Rétrécir une fenêtre à la largeur d'un téléphone pendant un appel | Tous les boutons restent là | |
| 13.12 | Administratrice : « Réglages », activer le lien de secours, puis rouvrir la page d'appel | Le lien apparaît, avec une phrase claire. L'éteindre ensuite | |
| 13.13 | Administratrice : essayer d'activer l'enregistrement | Le site refuse et dit pourquoi : le service n'est pas installé | |

Pour recommencer : `Ctrl+C`, puis `pnpm essai --appel`. Un rendez-vous en cours est réutilisé.

## Séance F. Facultatif

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| F.1 | `lina@example.com` : télécharger ses données et ouvrir le fichier | On s'y retrouve | |
| F.2 | Lina : supprimer son compte | On comprend ce qui est effacé et ce qui reste | |
| F.3 | `/espace/compte`, Claire : changer le pays et le fuseau | Les heures suivent | |
| F.4 | Awa : écrire son profil, puis retirer l'accord pour la photo | Le ton des questions donne envie d'écrire | |
| F.5 | Couper le Wi-Fi en écrivant un plan, puis le remettre | L'écran dit la vérité à chaque moment | |
| F.6 | Animations réduites dans les réglages de l'ordinateur, puis l'accueil | Images fixes, tous les textes présents | |
| F.7 | Administratrice : arrêter Noor et confier ses mamans | On sait à qui va chaque maman | |
| F.8 | Zoom du navigateur à 200 % dans chaque espace | Tout reste utilisable | |

## Séance S. La contestation Stripe, jusqu'à l'alerte

À faire avant tout argent réel. **C'est vous, et vous seul(e), qui manipulez les clés.** Ne les collez jamais dans une conversation.

**Ce qu'il faut :** Internet, la commande `stripe` et une clé de test avec le droit **« Disputes, lecture »**. La clé donnée par un bac à sable sans compte **n'a pas ce droit**.

1. **Le bac à sable de 7 jours a expiré ?** Dans votre terminal : `stripe sandbox create --email votre-adresse`.
2. Le rattacher à un compte, avant 7 jours : `stripe sandbox claim`.
3. Dans l'espace Stripe de ce bac à sable, créer une clé restreinte. Droits : la liste « Clé restreinte » de [stripe.md](stripe.md), avec « Disputes » et « Events » en lecture.
4. Dans `.env` seulement : `PAYMENT_PROVIDER=stripe` et `STRIPE_SECRET_KEY=`. La clé doit contenir `_test_`.
5. Second terminal : `stripe listen --forward-to http://localhost:3000/api/payments/notification`. Copier le secret affiché dans `STRIPE_WEBHOOK_SECRET=`.
6. Lancer `pnpm essai --neuf --stripe`.

| N° | Geste | Résultat attendu | OK / PROBLÈME |
| --- | --- | --- | --- |
| S.1 | Awa envoie une proposition à Zoé, en trois fois. Payer avec 4000 0000 0000 0259 | L'accès s'ouvre. « Mode test » est bien visible | |
| S.2 | Attendre deux minutes, regarder Mailpit | L'administratrice reçoit l'alerte, avec la date limite | |
| S.3 | Ouvrir la vente | On sait quoi faire et où répondre | |
| S.4 | Entrer comme Zoé | Son accès est toujours ouvert | |
| S.5 | Dans Stripe, accepter la contestation (donc la perdre) | La vente le dit, et propose de fermer l'accès, avec un code | |
| S.6 | L'achat au clavier jusqu'au bout, page de Stripe comprise | Possible sans souris | |

Ensuite, retirer `PAYMENT_PROVIDER=stripe` de `.env`. Autres cartes de test : [stripe.md](stripe.md). **Jamais une vraie carte.**

## Séance T. À faire sur le site privé, à l'étape 13B

Les essais d'appel, de rappel et d'agenda sur deux vrais téléphones sont dans [mise-en-ligne.md](mise-en-ligne.md), avec un tableau à cocher. Ceux-ci viennent en plus.

- [ ] Accueil sur un vrai iPhone et un vrai Android : fluide, le téléphone ne chauffe pas.
- [ ] Toucher un numéro d'alerte : le bon numéro s'affiche. Ne pas appeler les urgences pour essayer.
- [ ] Un achat complet dans Safari, puis au clavier sur Mac.
- [ ] Écouter un module, écran verrouillé : le son continue, le titre est neutre.
- [ ] Ajouter le site à l'écran d'accueil, sur iPhone puis Android.
- [ ] Recevoir une notification, écran verrouillé : rien d'intime.
- [ ] Mode avion : seulement les numéros d'urgence.
- [ ] Imprimer un plan depuis un iPhone et un Android.
- [ ] Ouvrir le fichier calendrier sur les deux. Déplacer le rendez-vous : un seul événement reste.
- [ ] Un appel entre un vrai iPhone et un vrai Android, en 4G. Puis passer du Wi-Fi à la 4G pendant l'appel.
- [ ] Un appel depuis un réseau fermé : hôpital, hôtel ou entreprise.
- [ ] Un groupe de huit personnes, chacune chez elle.
- [ ] Recevoir un appel téléphonique pendant l'appel vidéo : le son revient ensuite.
- [ ] VoiceOver, TalkBack et NVDA : réserver, payer, répondre au plan, écrire un message.
- [ ] Envoyer une vidéo et une photo prises avec un téléphone.
- [ ] Un e-mail reçu dans une vraie boîte Gmail et une vraie boîte Outlook, bouton « Se désabonner » compris.
- [ ] Cinq femmes de la cible réservent et paient seules.
