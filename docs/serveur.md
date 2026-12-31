# Le serveur

Tout ce qui tourne en ligne, et pourquoi. Pour l'installer pas à pas : [mise-en-ligne.md](mise-en-ligne.md). Les fichiers sont dans `deploiement/`.

## Ce qui tourne

| Programme | Rôle | Vu d'Internet |
| --- | --- | --- |
| Caddy | HTTPS, certificats, porte du site privé | 80, 443 |
| Site et worker | Le même code, deux processus | Non |
| PostgreSQL, Redis | Données. Aucun accès à Internet | Non |
| LiveKit | Appels | 7882 UDP, 7881 TCP, 3478 UDP |
| Sauvegarde | [sauvegardes.md](sauvegardes.md) | Non |
| Prometheus, Alertmanager, Grafana, GlitchTip | [suivi.md](suivi.md) | Non |

L'enregistrement des appels **n'est pas installé**.

**Docker et le pare-feu.** Docker sait ouvrir un port par-dessus le pare-feu. Ici, il n'en publie aucun sur Internet : Caddy et LiveKit parlent directement sur le réseau du serveur, où le
pare-feu s'applique ; le reste n'écoute que sur `127.0.0.1`. En plus, `/etc/docker/daemon.json` garde sur la machine tout port publié par erreur.

**Droits.** Chaque conteneur tourne sans privilège, en lecture seule, avec une limite de mémoire. Le compte du site dans PostgreSQL lit et écrit des lignes, mais ne peut pas changer une table.

## Les deux phases

| | Phase 1 `essai` | Phase 2 `public` |
| --- | --- | --- |
| Adresse | `essai.yourfavouritedoula.com` | `yourfavouritedoula.com`, et `www` y mène |
| Porte | Mot de passe avant tout le site | Le même mot de passe, jusqu'à `yfd ouvrir` |
| Moteurs de recherche | Jamais, même si tout est relu | Seulement quand `check:publication` passe |
| Paiements | Bac à sable de Stripe. Une vraie clé est refusée | Vraie clé avec `REAL_PAYMENTS=oui`. Le bac à sable est refusé |
| Contenus non relus | Visibles, pour essayer | Invisibles |
| Données | Fictives | Base neuve |

Chaque phase a son dossier (`/srv/yfd/essai`, `/srv/yfd/public`), ses mots de passe, ses clés et sa base. Une sauvegarde de l'une est refusée par l'autre. **Une seule tourne à la fois.**

**Le contrôle de publication** bloque la phase 2 seulement. `yfd ouvrir` refuse tant qu'il reste un point à régler. Ensuite, chaque nouvelle version repasse le contrôle avant de remplacer la précédente. Le
mot de passe reste donc le temps de créer les comptes de l'équipe et de relire les contenus. `yfd fermer` remet la porte à tout moment.

Trois adresses passent sans ce mot de passe : les événements de Stripe et de Resend, signés, et `/api/health`, qui dit seulement « ok ». Les appels ont leur propre adresse et
leur propre jeton.

## Mettre à jour

`yfd deployer VERSION` fait, dans l'ordre : images, sauvegarde vérifiée, migration, démarrage, contrôle par l'adresse publique. Un échec remet l'ancienne version toute seule.

**Quand une migration ne peut pas revenir en arrière.** Avant de toucher à la base, `yfd` lit les migrations qui attendent. Une table ou une colonne ajoutée ne gêne pas l'ancienne version : le retour est
simple. Le site ferme seulement le temps de la copie et de la migration. Une colonne retirée, renommée ou devenue obligatoire, oui. Dans ce cas il s'arrête, le dit, et demande `--sans-retour`. Il ferme alors le site le temps de la mise à jour :

- échec pendant la mise à jour : la base d'avant revient toute seule, rien n'est perdu ;
- problème découvert plus tard : `yfd revenir --avec-base` remet la base d'avant. **Ce qui a été écrit entre-temps disparaît du site.** Mieux vaut souvent corriger et redéployer.

Ce contrôle lit le texte SQL. Il se trompe plutôt du côté prudent, mais ne remplace pas une relecture.

## Les images

GitHub Actions (`.github/workflows/images.yml`) vérifie le code, construit les deux images, cherche les failles connues, puis les range, privées. Il ne déploie rien et n'a aucun accès au serveur. Votre
ordinateur, dont la mémoire est abîmée, ne construit rien pour le vrai site.

## Le port 443 et les réseaux très fermés

Certains hôpitaux et entreprises ne laissent sortir que le port 443. Les appels y passeraient avec TURN chiffré, à condition de l'avoir **sur ce port**. Étudié, puis **écarté** :

- LiveKit annonce toujours TURN chiffré sur le port 443, quel que soit le réglage (lu dans son code, version 1.14.1). Un autre port, comme le 5349, ne servirait à rien : aucun navigateur ne l'essaierait.
- Partager le 443 avec le site demande un module de Caddy (`caddy-l4`) que ses auteurs disent expérimental. Une erreur y couperait tout le site.
- La bonne solution est une **seconde adresse IPv4**, avec TURN seul sur son port 443, un nom et un certificat. À demander à Hostinger si des mères n'arrivent pas à entrer.

En attendant, trois chemins existent : UDP 7882, puis TCP 7881, puis TURN en UDP 3478. Un réseau qui ne laisse que le 443 **bloque l'appel** ; le reste du site marche. Le geste : passer du Wi-Fi au
réseau mobile, ou activer le lien de secours de la doula.
