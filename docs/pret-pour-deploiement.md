# Prêt pour le déploiement ?

État au 29 décembre 2026, fin de l'étape 12. **Réponse courte : le code est prêt pour une préproduction fermée. Il ne l'est pas pour de vraies clientes.**
Rien n'a été déployé.

## Ce qui est prêt

Version de production lancée ici avec une configuration de serveur : base neuve, adresse https publique fictive, clés neuves.

| Point | Résultat |
| --- | --- |
| Mauvaise configuration | Le site refuse de démarrer : proxy oublié, http, clé absente ou en double, paiement simulé, médias locaux |
| En-têtes et CSP | Présents, sans exception pour les scripts |
| Cookies | `Secure`, `HttpOnly`, `SameSite`, `__Host-` |
| Outils de développement et page du faux paiement | 404 |
| Comptes de test | Aucun : 0 compte sur une base neuve, et le remplissage de test refuse la production |
| Erreurs | Message court, sans détail interne |
| Pages non relues | « noindex » partout, jusqu'à ce que tout soit relu |
| Migrations | De zéro et depuis l'état actuel : même résultat |
| Restauration | Une sauvegarde a été restaurée ; ses textes chiffrés se lisent avec la bonne clé, et pas avec une autre |

## Ce qui bloque la mise en ligne

| Quoi | Qui |
| --- | --- |
| Savoir si un hébergeur certifié HDS est nécessaire | Juriste, puis vous |
| Pays et enregistrement de l'entreprise, mentions légales | Vous |
| Politique de confidentialité et textes d'accord validés | Juriste |
| Signes d'alerte, numéros et lieux d'écoute relus | Soignant |
| Au moins une vraie doula, avec profil, horaires et lien visio | Vous et la doula |
| Serveur, nom de domaine, Caddy et vrai certificat | Étape 13 |
| Appels vidéo : adresse, ports, TURN et certificat ([appels-video.md](appels-video.md)) ; `/twirp` fermé au public | Étape 13 |
| Service d'e-mails, avec SPF, DKIM, et suivi des clics **désactivé** | Vous choisissez, étape 13 règle |
| Sauvegarde quotidienne, chiffrée, copiée ailleurs, et restaurée une fois en vrai | Étape 13 |
| Clés neuves, gardées hors du serveur (voir plus bas) | Vous et l'étape 13 |
| Mot de passe pour Redis ; compte de base limité pour le site | Étape 13 |
| Redémarrage automatique du site **et** du worker | Étape 13 |
| Alerte quand un e-mail, un paiement ou le site échoue | Étape 13 |
| Essais sur un vrai iPhone, un vrai Android et avec un lecteur d'écran | Vous, en préproduction |

## Ce qui bloque seulement la vente

| Quoi | Qui |
| --- | --- |
| Les six modules, relus, avec vidéo, audio et sous-titres | Doula, puis soignant |
| Les 27 messages de la semaine | Doula, puis soignant |
| Conditions de vente, rétractation, paiement en trois fois, TVA | Juriste |
| Compte Stripe vérifié, puis la liste « Passer en réel » de [stripe.md](stripe.md) | Vous |
| Une contestation essayée jusqu'à l'alerte | Vous ([tests-manuels.md](tests-manuels.md), séance S) |
| Bunny Stream branché | Étape 13 |
| Rémunération des doulas | Étape 10B |

## Ce qui est recommandé, sans bloquer

- Un test d'intrusion par une personne extérieure, avant les premières vraies clientes. L'audit de l'étape 12 ne le remplace pas.
- Deux administrateurs plutôt qu'un.
- Une mesure de charge sur le vrai serveur. Ici : 25 mères actives, 314 comptes, 6 000 messages, 715 demandes en 25 secondes, aucun refus.

## Où garder les clés

Une sauvegarde sans `MESSAGE_KEY` ne permet plus **jamais** de lire les messages ni les carnets. Une sauvegarde **avec** sa clé à côté se lit comme un livre ouvert.

| Clé | Si elle est perdue | Si elle est volée |
| --- | --- | --- |
| `MESSAGE_KEY` | Messages et carnets perdus pour toujours | Avec une copie de la base, tout se lit. La changer : `pnpm messages:rekey` |
| `TOTP_KEY` | Chaque personne doit réactiver ses codes | Avec une copie de la base, les codes se calculent |
| `AUTH_KEY` | Codes en cours et limites remis à zéro | Les empreintes peuvent être devinées |
| `LIVEKIT_API_SECRET` | Les appels en cours se ferment. En créer une autre : `pnpm video:keys` | Entrer dans une salle, si l'on connaît son nom, tiré au hasard. À changer tout de suite |
| `PUSH_KEY` | Chaque appareil doit réactiver ses notifications | Envoi de fausses notifications |
| Clé des sauvegardes | Les sauvegardes ne servent plus à rien | Les sauvegardes se lisent |

1. Une copie dans un gestionnaire de mots de passe, avec double authentification.
2. Une copie sur papier ou clé USB chiffrée, dans un autre lieu.
3. Jamais dans le dossier des sauvegardes, ni chez le même hébergeur, ni dans Git, ni dans un e-mail.
4. Une fois par trimestre : restaurer une sauvegarde sur une machine à part, avec la clé **de la copie**, et ouvrir un message.
5. Sauvegarder ensemble la base et le dossier `FILES_DIR`.

## Services extérieurs

Le site ne parle qu'à quatre sortes de services : l'envoi d'e-mails, Stripe, les notifications d'Apple, Google, Mozilla et Microsoft, et bientôt Bunny
Stream. Le navigateur d'une visiteuse n'en contacte aucun, sauf la page de paiement de Stripe. Les appels vidéo passent par notre propre serveur.

## Le jour de la mise en ligne

1. `pnpm check:publication`, sans manque.
2. Refaire les 18 vérifications « sur le serveur » de [asvs.md](asvs.md).
3. `TRUSTED_PROXIES` avec la vraie adresse de Caddy. Sinon le site ne démarre pas.
4. Le journal de Caddy sans les adresses complètes.
5. Ouvrir `/.git/config`, `/.env` et `/dev/design` : 404.
