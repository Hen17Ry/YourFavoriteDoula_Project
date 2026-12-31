# Appels vidéo

Les appels se font dans le site, en vidéo ou en audio. Le son et l'image passent par **LiveKit**, un logiciel libre installé chez nous. Aucune autre
entreprise ne les reçoit. Versions fixées : serveur 1.14.1, enregistrement 1.16.0, `livekit-client` 2.26.3, `livekit-server-sdk` 2.21.0.

## L'essentiel

- Trois usages : appel découverte, rendez-vous individuel, séance de groupe (douze mères et leur doula).
- La salle ouvre 10 minutes avant l'heure et ferme 30 minutes après la fin prévue. La mère attend tant que sa doula n'est pas là.
- Finir un appel ne conclut rien : ni « Fait », ni une vente. La doula le note elle-même.
- L'administrateur ne peut ni entrer, ni écouter.
- Le lien externe de la doula est un secours. Il n'apparaît que si l'administrateur l'active dans « Réglages ».

**Ce que le site ne dit pas, parce que ce serait faux :** que l'appel est « chiffré de bout en bout ». Il est chiffré entre chaque navigateur et notre serveur. Le
serveur, lui, relaie le son et l'image.

## Comment ça marche

1. La page `/espace/appel/…` ou `/doula/appel/…` demande au site le droit d'entrer.
2. Le site vérifie le rôle, le rendez-vous, l'heure et l'accès. Puis il donne un jeton : une personne, une salle, deux minutes.
3. Le navigateur se connecte à LiveKit avec ce jeton.
4. LiveKit annonce au site qui arrive et qui part. Chaque annonce est signée et ne compte qu'une fois.
5. Toutes les dix secondes, le worker relit les salles ouvertes. Accès retiré, rendez-vous annulé, compte bloqué : la personne sort.

| Fichier | Rôle |
| --- | --- |
| `server/utils/rooms/provider.ts` | Ce qu'un service vidéo doit savoir faire. Le reste du code ne connaît que cela |
| `server/utils/rooms/livekit.ts` | Seul fichier du serveur qui connaît LiveKit |
| `app/composables/useCall.ts` | Seul fichier de l'écran qui connaît LiveKit |
| `server/utils/rooms/seats.ts` | Qui a sa place, et quand |
| `server/utils/rooms/recordings.ts` | Demande, accord, arrêt, effacement d'un enregistrement |

**On garde :** présence, début, fin, incidents techniques (30 jours). **On ne garde pas :** le son, l'image, la discussion écrite.

## Lancer en local

`pnpm services:up` démarre aussi LiveKit et crée ses clés dans `.env`, sans les afficher. `pnpm essai --appel` prépare un rendez-vous et ouvre tout. Rien ne passe
par Internet. L'essai à deux navigateurs est dans [tests-manuels.md](tests-manuels.md), séance 13.

| Port local | Usage | Ouvert sur |
| --- | --- | --- |
| 7880 | Connexion à la salle | `127.0.0.1` |
| 7882 (UDP) | Son et image | `docker0`, l'adresse interne de Docker |
| 7890, 7892 | Les mêmes, pour les tests | Pareil |

`docker0`, parce que Firefox refuse `127.0.0.1` pour le son et l'image. Si `ip -4 addr show docker0` ne donne pas `172.17.0.1`, écrire la bonne adresse dans
`DOCKER_IP`. Un téléphone ne peut pas entrer dans une salle locale : c'est voulu, et cela attend l'étape 13.

## Sur le vrai serveur (étape 13)

Rien de cette partie n'a été essayé : il faut un vrai serveur et un nom de domaine.

| Port | Usage | Depuis Internet |
| --- | --- | --- |
| 443 (TCP), `appels.domaine` | Connexion, par Caddy vers 7880. **Laisser passer seulement `/rtc` et ce qui suit** | Oui |
| 7882 (UDP) | Son et image | Oui |
| 7881 (TCP) | Son et image quand l'UDP est bloqué | Oui |
| 3478 (UDP) | TURN et STUN | Oui |
| 5349 (TCP), mieux sur le 443 d'une seconde adresse IP | TURN chiffré, pour les réseaux très fermés : hôpital, hôtel, entreprise | Oui |
| 7880 | LiveKit sans protection | **Jamais** |
| `/twirp` | Administration de LiveKit | **Jamais.** Le site y parle en interne |
| 7883, 7980, 6381 | Enregistrement et son Redis | **Jamais.** Le port 7883 écoute sur toutes les adresses : le fermer dans le pare-feu |

À régler ce jour-là :

- `LIVEKIT_PUBLIC_URL=wss://appels.domaine`. Le site refuse de démarrer avec une adresse `ws:`.
- `LIVEKIT_URL` reste une adresse interne. Des clés neuves : `pnpm video:keys`.
- Dans la configuration de LiveKit : `use_external_ip: true` ou `node_ip` avec l'adresse publique, `tcp_port: 7881`, et l'adresse des annonces vers le site.
- Notre propre STUN, pour ne pas demander l'adresse d'une mère à un serveur de Google.
- TURN : `turn.enabled`, un domaine et un certificat (`LIVEKIT_TURN_CERT`, `LIVEKIT_TURN_KEY`). Essayer avec un réseau où l'UDP est coupé.
- **Firefox derrière un proxy d'entreprise** ne passe que par TURN chiffré. Sans lui, ces mères n'entrent pas.

### Quel serveur ?

Ordres de grandeur, à mesurer sur le vrai serveur.

| Cas | Processeur et mémoire | Remarque |
| --- | --- | --- |
| Appels à deux, un groupe de temps en temps | 2 cœurs, 4 Go en plus du site | LiveKit relaie, il ne transforme rien |
| Un groupe de treize | Pareil, avec un bon débit | Prévoir 50 Mbit/s en sortie par groupe |
| Avec enregistrement du son | 4 cœurs, 8 Go au total au moins | LiveKit demande 4 cœurs et 4 Go pour ce service seul. L'image pèse 3,8 Go |

Mesuré ici, un seul enregistrement du son : un quart de cœur en moyenne, 1,2 au plus haut, 151 Mo de mémoire.

## Enregistrement : prêt, mais éteint

Le son seulement, des rendez-vous individuels seulement. Jamais un appel découverte, jamais un groupe.

1. La doula demande. La mère lit ce qui est gardé, puis accepte ou refuse. Un refus ne laisse aucune trace durable et ne change rien.
2. Le voyant reste visible des deux côtés. Chacune peut arrêter à tout moment. L'enregistrement s'arrête aussi quand l'une sort.
3. Le fichier est chiffré, avec sa propre clé. L'original est effacé aussitôt.
4. Les deux l'écoutent dans le site. La mère peut l'effacer. Il s'efface seul après 30 jours (**À VALIDER**, réglable de 1 à 90).

**Pour l'installer**, après l'accord d'un juriste ([dossier-juriste.md](dossier-juriste.md), partie 6) :

1. Dans `.env`, écrire `LIVEKIT_REDIS`, `RECORDING_DIR` et `RECORDING_HEALTH_URL`. Le modèle est dans `.env.example`.
2. `pnpm recording:up`, puis relancer le site et le worker.
3. « Réglages », « Enregistrement des rendez-vous » : activer. Le site refuse si le service ne répond pas.

Le son passe en clair quelques instants dans `RECORDING_DIR`, avant d'être chiffré. Ce dossier ne doit pas entrer dans les sauvegardes. Le dossier `FILES_DIR`, lui, y entre :
un enregistrement effacé reste donc, chiffré, dans les anciennes sauvegardes.

`pnpm recording:test` fait un vrai enregistrement de quelques secondes, l'écoute, puis l'efface.

## Pannes courantes

| Ce qu'on voit | Pourquoi | Quoi faire |
| --- | --- | --- |
| L'écran dit que les appels sont en panne | LiveKit est arrêté, ou ses clés manquent | `docker compose ps livekit`, puis `pnpm services:up`. Le reste du site marche |
| « On n'arrive pas à vous connecter » | Le son et l'image ne passent pas | En local : vérifier `DOCKER_IP`. Sur un vrai site : ports UDP et TURN |
| La mère attend sans fin | La doula n'est pas entrée, ou une autre doula suit cette mère | Regarder qui l'accompagne dans « Mamans » |
| Entrée refusée après un changement de clés | LiveKit garde les anciennes | Relancer les services, le site **et** le worker |
| Après une coupure, l'image reste figée, puis repart seule | Firefox se dit parfois reconnecté alors que rien n'arrive | Rien : `proveReturn()` compte ce qui arrive, et refait l'entrée à la même place en six secondes environ |
| Une personne reste après une annulation | Le worker est arrêté | `pnpm worker`. « État du service » le dit |
| Personne ne sort ni n'arrive dans l'historique | Les annonces n'arrivent pas au site | Vérifier l'adresse `webhook.urls` : le port du site a peut-être changé |
| Le réglage d'enregistrement refuse de s'activer | Service arrêté, dossier interdit, ou `LIVEKIT_REDIS` absent | Refaire les trois étapes ci-dessus |
| Pas d'image dans Safari sous Linux | Ce navigateur de test n'a pas WebRTC | Rien : essayer sur un vrai iPhone à l'étape 13 |

**LiveKit en panne longtemps :** activer le lien de secours dans « Réglages ». Chaque mère voit alors le lien de sa doula, seulement pendant l'heure de son rendez-vous.
