# Tests à faire soi-même

Liste à cocher de ce que tu dois essayer toi-même, depuis l'étape 3. Prévue pour l'étape 12, elle se complète à chaque étape. Les tests automatiques ne remplacent pas ton œil.

## Avant de commencer

1. `pnpm services:up`, `pnpm db:migrate`, `pnpm db:seed`, puis `pnpm local`.
2. Site : http://127.0.0.1:3000. E-mails : http://127.0.0.1:8025. Dans Chrome ou Firefox : Safari refuse la connexion en http local.
3. Se connecter : écrire l'adresse du compte, puis ouvrir le lien reçu dans la boîte de test.

| Compte | Qui |
| --- | --- |
| `claire@example.com` | Mère enceinte, dans le groupe d'Awa |
| `ines@example.com` | Mère après la naissance, cinq rendez-vous avec Awa |
| `julie@example.com` | Mère en pause, dans le groupe d'Awa |
| `camille@example.com` | Mère au Québec, sans date, avec Maëlle |
| `lina@example.com` | Mère à La Réunion, sans date, avec Noor |
| `doula@example.com` | Awa, doula |
| `maelle@example.com`, `noor@example.com` | Doulas de Camille et de Lina |
| `admin@example.com` | Administrateur |

La doula et l'administrateur doivent activer la double authentification : voir le README, « sans téléphone ».

## Site public (étapes 3B à 4)

- [ ] `/`, sans compte : faire défiler lentement jusqu'en bas. **Attendu :** le récit suit le doigt, sans saccade, et chaque texte se lit.
- [ ] `/`, sur un vrai téléphone : même chose. **Attendu :** le téléphone ne chauffe pas, rien ne dépasse.
- [ ] `/`, animations réduites dans les réglages de l'appareil. **Attendu :** images fixes, tous les textes présents.
- [ ] `/signes-alerte` : choisir chaque pays et toucher un numéro. **Attendu :** le bon numéro s'ouvre dans le téléphone. Ne pas appeler les urgences pour essayer.
- [ ] Pied de page : ouvrir chaque lien. **Attendu :** les pages légales s'ouvrent, avec leurs « À VALIDER ».

## Connexion et compte (3E, 3F)

- [ ] `/connexion`, `claire@example.com` : ouvrir le lien reçu. **Attendu :** son espace s'ouvre. Le même lien ne marche pas deux fois.
- [ ] `/connexion`, même compte : écrire le code au lieu du lien. **Attendu :** même résultat.
- [ ] `/connexion`, adresse inconnue. **Attendu :** même message que pour un vrai compte, aucun e-mail.
- [ ] `/espace/compte`, Claire : changer le prénom, le pays et le fuseau. **Attendu :** « C'est enregistré », les heures suivent.
- [ ] `/espace/compte`, Claire : ajouter une date, puis retirer l'accord. **Attendu :** la case n'est pas cochée d'avance, la date disparaît.
- [ ] `/espace/compte`, Claire : activer la double authentification avec une vraie application. **Attendu :** le code est demandé ensuite.
- [ ] `/espace/compte`, Lina : télécharger ses données, puis supprimer son compte. **Attendu :** le fichier se lit, puis plus rien ne permet d'entrer.

## Appel découverte (5)

- [ ] `/reserver`, sans compte : réserver en visio, puis par téléphone. **Attendu :** l'heure est juste, l'e-mail arrive avec un fichier calendrier neutre.
- [ ] Lien de l'e-mail : déplacer, puis annuler. **Attendu :** chaque changement donne un seul e-mail.
- [ ] `/doula/appels`, `doula@example.com` : noter l'appel « fait ». **Attendu :** « Proposer une offre » apparaît.
- [ ] `/doula/disponibilites`, Awa : fermer une journée. **Attendu :** ce jour disparaît de `/reserver`.

## Administrateur et doulas (5B)

- [ ] `/admin/doulas`, administrateur : inviter une nouvelle adresse, puis suivre l'e-mail jusqu'au bout. **Attendu :** la nouvelle doula arrive dans son espace.
- [ ] `/admin/doulas`, administrateur : désactiver Noor en confiant ses clientes. **Attendu :** elle ne peut plus entrer, le journal le montre.
- [ ] `/admin/reglages`, administrateur : lire chaque ligne. **Attendu :** chaque réglage se comprend seul.

## Vente, sans argent (6A)

- [ ] `/doula/appels`, Awa : envoyer une proposition en trois fois. **Attendu :** le prix n'est jamais modifiable.
- [ ] Lien de l'e-mail, comme la mère : payer sur la page de test. **Attendu :** l'espace s'ouvre, un seul reçu.
- [ ] La même chose, en faisant échouer la carte. **Attendu :** rien n'est ouvert, le message ne culpabilise pas.
- [ ] `/espace/achats`, cette mère. **Attendu :** les trois échéances et leurs dates.
- [ ] `/admin/ventes`, administrateur : rembourser une partie, puis exporter. **Attendu :** le montant est juste, aucun nom dans le fichier.

## Vente avec Stripe, en bac à sable (6B)

Suivre d'abord « Lancer en local » dans [stripe.md](stripe.md). **Seulement les cartes de test de ce document, jamais une vraie.**

- [ ] Lien de l'e-mail, en trois fois : lire la case sur la carte. **Attendu :** montants, dates et total se comprennent du premier coup.
- [ ] Chaque écran où l'on paie. **Attendu :** « Mode test : aucun argent réel » se voit tout de suite.
- [ ] Page de Stripe, sur téléphone : payer avec la carte qui réussit. **Attendu :** le libellé ne dit rien d'une grossesse, le retour confirme.
- [ ] La même chose avec la carte qui demande une validation. **Attendu :** on comprend ce que la banque demande.
- [ ] `/espace/achats`, cette mère : « Changer de carte ». **Attendu :** rien n'est débité, un message le confirme.
- [ ] `/admin/ventes`, administrateur : tout rembourser. **Attendu :** l'accès se ferme après la confirmation, l'e-mail arrive.
- [ ] Payer avec la carte qui conteste, puis ouvrir la vente. **Attendu :** la date limite est claire, on sait où répondre.
- [ ] **La contestation jusqu'à l'alerte :** `pnpm local` et l'écoute de Stripe lancés, avec le droit « Disputes, lecture ». Payer avec la carte qui conteste. **Attendu :** l'e-mail d'alerte arrive, l'accès reste ouvert, aucune autre échéance ne part. Perdue : l'administrateur peut fermer l'accès, avec un code.
- [ ] **L'achat au clavier sur WebKit (Safari) :** du lien de l'e-mail au retour, sans souris. **Attendu :** on voit toujours où l'on est, page de Stripe comprise.

## Programme (7)

- [ ] `/espace/programme`, Claire : ouvrir un module, regarder, écouter, lire. **Attendu :** la place est gardée en changeant de format.
- [ ] Le même module, sur un vrai téléphone : écran verrouillé pendant l'écoute. **Attendu :** le son continue, le titre affiché est neutre.
- [ ] « Mode nuit ». **Attendu :** tout se lit dans le noir, sans éblouir.

## Rendez-vous et messages (8)

- [ ] `/espace/rendez-vous`, `ines@example.com` : réserver, déplacer, annuler. **Attendu :** le nombre restant est juste.
- [ ] Même page, 15 minutes avant. **Attendu :** le bouton de la visio apparaît, et pas avant.
- [ ] `/espace/messages`, Claire, puis `/doula/messages`, Awa : se répondre depuis deux navigateurs. **Attendu :** le message arrive en moins de 20 secondes, jamais « vu ».
- [ ] `/doula/messages`, Awa : lire « Inquiète pour une cliente ? ». **Attendu :** la marche à suivre est claire, même un jour difficile.

## « Ma situation a changé » (9)

À lire lentement, en imaginant que tu viens de perdre ton bébé.

- [ ] `/espace`, Claire : trouver « Ma situation a changé » en bas de page. **Attendu :** facile à trouver, sans attirer l'œil. Deux gestes en tout.
- [ ] `/espace/pause`, Claire : lire sans confirmer. **Attendu :** tout est clair, aucune question, aucune phrase qui fait mal.
- [ ] Même page : cocher la case, puis confirmer. **Attendu :** l'espace devient lilas et calme : ni image, ni module, ni semaine, ni bébé.
- [ ] `/espace`, en pause : ouvrir « Après une perte ». **Attendu :** des numéros du bon pays, avec « À VALIDER ».
- [ ] `/espace/rendez-vous`, `/espace/messages`, `/espace/achats`, `/espace/compte`, en pause. **Attendu :** le même calme partout.
- [ ] `/espace`, en pause : effacer les dates. **Attendu :** un seul geste, le compte reste.
- [ ] `/doula/clientes`, Awa, puis la fiche de Claire. **Attendu :** « En pause » et une courte aide, sans raison.
- [ ] Mettre aussi en pause la mère de la vente en trois fois, puis `/admin/ventes`, administrateur. **Attendu :** « Compte en pause, ne pas relancer » sur sa vente, sans raison. Ses échéances sont « Suspendu » dans ses achats.
- [ ] `/espace`, en pause : reprendre. **Attendu :** ce qui va revenir est annoncé avant, puis les dates sont demandées à nouveau, vides.
- [ ] `/espace`, `julie@example.com`. **Attendu :** déjà en pause dès la connexion.

## Message de la semaine (9)

- [ ] `/espace/compte?ouvrir=semaine`, Claire : choisir l'e-mail, le jour d'aujourd'hui et le prochain moment. **Attendu :** un seul message dans la boîte de test, dans les deux heures.
- [ ] Cet e-mail, sur un vrai téléphone. **Attendu :** court, agréable, objet et aperçu neutres.
- [ ] Lien « Les arrêter », sans être connectée. **Attendu :** ouvrir la page n'arrête rien ; le bouton, oui.
- [ ] `/espace`, Camille, sans date. **Attendu :** une phrase explique pourquoi rien ne part.

## Application et notifications (9, puis à refaire en ligne à l'étape 13)

Demande une adresse en https, sauf sur l'ordinateur lui-même.

- [ ] iPhone, Safari : la phrase d'aide s'affiche une fois, puis plus jamais. L'ajouter à l'écran d'accueil. **Attendu :** la bonne icône, une ouverture plein écran.
- [ ] iPhone, depuis cette icône : choisir « Par notification ». **Attendu :** la demande arrive après « Enregistrer », jamais avant.
- [ ] Android et ordinateur : « Installer » dans « Mon compte ». **Attendu :** l'application s'ouvre dans sa fenêtre.
- [ ] Notification reçue, écran verrouillé. **Attendu :** « Vous avez un rappel dans YourFavoriteDoula », rien d'autre.
- [ ] Mode avion, puis ouvrir l'application. **Attendu :** les numéros d'urgence du pays, rien de privé.
- [ ] Se déconnecter, puis attendre le message suivant. **Attendu :** aucune notification sur cet appareil.

## Contenus et relecture (10)

Le mode d'emploi complet : [guide-administrateur.md](guide-administrateur.md).

- [ ] `/admin/publication`, administrateur. **Attendu :** tu sais quoi faire, et qui doit le faire, sans aide.
- [ ] `/admin/contenus`, administrateur : écrire un vrai message de la semaine, puis ouvrir l'aperçu. **Attendu :** facile, sans développeur. L'aperçu suit chaque enregistrement.
- [ ] Même texte : couper le wifi en écrivant, puis le remettre. **Attendu :** rien n'est perdu.
- [ ] Même texte, ouvert par deux administrateurs. **Attendu :** le second est prévenu et choisit.
- [ ] `/admin/relecteurs`, administrateur : inviter une adresse de test, puis suivre l'e-mail. **Attendu :** cette personne ne voit que les textes de son domaine.
- [ ] `/relecture`, cette personne : commenter un passage, demander une correction. **Attendu :** l'administrateur voit la remarque au bon endroit.
- [ ] Approuver, attendre un jour, mettre en ligne, puis changer une virgule. **Attendu :** l'ancienne version reste sur le site.
- [ ] `/doula/profil`, Awa : ajouter une photo de ton téléphone, prise dehors. **Attendu :** l'envoi montre sa progression. Le portrait est net.
- [ ] `/doula/profil`, Awa : retirer l'accord pour la photo. **Attendu :** elle disparaît de l'accueil aussitôt.
- [ ] Vidéo d'un vrai téléphone, dans un module. **Attendu :** elle se lit dans l'aperçu.
- [ ] `/espace/compte?ouvrir=dates`, `camille@example.com`. **Attendu :** recevoir par e-mail et ne rien recevoir se voient autant l'un que l'autre.
- [ ] `/espace`, `julie@example.com` : reprendre. **Attendu :** la nouvelle date de fin est claire.

## Mon carnet (11)

- [ ] `/espace/carnet`, Claire : remplir un plan de naissance d'une main, sur téléphone. **Attendu :** moins de 15 minutes, aucune question ne met mal à l'aise, tout peut se passer.
- [ ] Relire les questions en imaginant une césarienne prévue, puis un biberon choisi. **Attendu :** aucun choix ne semble meilleur.
- [ ] « Voir la feuille à imprimer » : imprimer en A4, puis en Letter. **Attendu :** lisible à bout de bras, rien de coupé. Montrer la feuille à une sage-femme.
- [ ] La même chose depuis un iPhone et un Android, « Enregistrer en PDF ». **Attendu :** le nom du fichier ne dit rien.
- [ ] Mode avion en écrivant, puis retour du réseau. **Attendu :** l'écran dit la vérité à chaque moment.
- [ ] `/espace/carnet/rendez-vous` : ajouter une question en marchant. **Attendu :** moins de 10 secondes. On ne confond pas avec les rendez-vous de la doula.
- [ ] Choisir un rappel, par e-mail puis par notification. **Attendu :** un seul, à l'heure, sans rien révéler.
- [ ] Télécharger le fichier calendrier et l'ouvrir sur iPhone et Android. **Attendu :** la bonne heure, le titre « Rendez-vous ».
- [ ] Partager un plan, ouvrir `/doula/clientes` avec Awa, puis arrêter. **Attendu :** Awa ne voit plus rien dès qu'elle recharge.
- [ ] VoiceOver ou TalkBack : répondre à deux questions, déplacer une question d'un rendez-vous. **Attendu :** chaque changement est annoncé.
- [ ] En pause, `/espace`. **Attendu :** aucune mention du carnet sur l'accueil. Il se retrouve dans « Compte ».
