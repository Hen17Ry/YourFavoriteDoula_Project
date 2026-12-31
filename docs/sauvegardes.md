# Sauvegardes

## Ce qui se passe tout seul

Chaque nuit à 3 h 10, et avant chaque mise à jour :

1. La base est lue d'un coup, avec le nombre de lignes de chaque table au même instant.
2. La base et les fichiers envoyés entrent dans **un seul fichier chiffré**. Rien n'est écrit en clair sur le disque.
3. Ce fichier est rouvert, puis **restauré dans une base à part**. Les nombres de lignes doivent être identiques. Sinon, la sauvegarde est refusée et une alerte part.
4. Les sauvegardes de plus de 30 jours s'effacent, jamais les trois dernières.
5. Si un stockage extérieur est réglé, le fichier y est copié et sa taille relue là-bas.

« État du service » montre la date de la dernière bonne sauvegarde.

## Les clés : à lire une fois

| Clé | Où | Rôle |
| --- | --- | --- |
| Clé **publique** des sauvegardes | Sur le serveur | Fermer un fichier. Elle ne l'ouvre pas |
| Clé **privée** des sauvegardes | Dans KeePassXC, **jamais sur le serveur** | L'ouvrir. Perdue, toutes les sauvegardes sont perdues |
| `MESSAGE_KEY`, `TOTP_KEY`, `AUTH_KEY` | Sur le serveur et dans KeePassXC, **jamais dans une sauvegarde** | Lire messages et carnets |

Un voleur du serveur ne peut donc pas lire les sauvegardes. Une sauvegarde volée ne donne ni messages ni carnets, même ouverte.

## Récupérer une copie sur votre ordinateur

Une fois par semaine, tant qu'aucun stockage extérieur n'est réglé. Sur votre ordinateur :

```bash
mkdir -p ~/sauvegardes-yfd
rsync -av --include='*.age' --include='suppressions.txt' --exclude='*' deploiement@IP-DU-SERVEUR:/srv/yfd/public/sauvegardes/ ~/sauvegardes-yfd/
```

Pendant la phase 1, remplacez `public` par `essai`. Les fichiers sont chiffrés : ils peuvent rester là.

## Copie automatique ailleurs

Il faut un stockage **compatible S3, en Europe**, chez un autre hébergeur que Hostinger. Créez un espace privé, une clé limitée à cet espace, puis sur le serveur :

```bash
yfd cle S3_ENDPOINT       # https://…
yfd cle S3_REGION
yfd cle S3_BUCKET
yfd cle S3_ACCESS_KEY
yfd cle S3_SECRET_KEY
yfd redemarrer sauvegarde
yfd sauvegarder           # doit finir par « copie extérieure : faite »
```

Si le stockage le propose, activez la protection contre l'effacement pendant 30 jours : un pirate qui prend le serveur ne pourra pas effacer les copies.

## Restaurer

```bash
yfd sauvegardes                 # la liste
yfd restaurer NOM-DU-FICHIER    # demande la clé privée, sans l'afficher
```

Le site s'arrête quelques minutes. L'état d'avant est mis de côté, pas effacé. Quand tout est vérifié : `yfd oublier-ancien-etat`. **Ne l'oubliez pas :** cet ancien état contient encore les comptes supprimés.

Serveur entièrement perdu : installez-en un neuf ([mise-en-ligne.md](mise-en-ligne.md)), recopiez-y le fichier et `suppressions.txt` dans `/srv/yfd/public/sauvegardes/`, remettez les clés gardées dans KeePassXC
dans `/srv/yfd/public/secrets/site.env`, puis `yfd restaurer`.

## Un compte supprimé reste supprimé

Restaurer une sauvegarde de lundi ferait revenir une personne partie mercredi. Une liste à part, `suppressions.txt`, garde donc le numéro interne de chaque compte supprimé et le jour. Aucun nom, aucun
e-mail. Elle est mise à jour chaque heure, copiée avec les sauvegardes, et `yfd restaurer` refait toutes ces suppressions **avant** de rouvrir le site.

**Les limites, à connaître :**

- Serveur entièrement perdu : une suppression faite après la dernière copie extérieure (une heure au plus, si le stockage est réglé) n'est pas dans la liste.
- Seuls les **comptes** supprimés sont refaits. Un carnet, une note ou un accord retiré après la sauvegarde revient avec elle. Restaurez donc toujours la plus récente, et prévenez les personnes concernées. **À VALIDER** avec un juriste.
- Une doula supprimée qui avait encore des clientes dans l'ancienne sauvegarde ne peut pas l'être toute seule : la commande le dit et s'arrête.

## Une fois par trimestre

Restaurez une sauvegarde sur le site d'essai d'un autre serveur, ou demandez-le à votre développeur, avec la clé **sortie de KeePassXC**. C'est la seule preuve que la bonne clé est bien gardée.
