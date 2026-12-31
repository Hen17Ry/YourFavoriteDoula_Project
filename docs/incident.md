# Incident : quoi faire, dans l'ordre

Gardez cette page **hors du serveur** : imprimée, ou dans KeePassXC. Écrivez l'heure de chaque geste. Ces notes serviront à la déclaration.

Trois règles, toujours :

1. **D'abord arrêter la fuite, ensuite comprendre.**
2. **Ne rien effacer.** Journaux et disque sont des preuves.
3. **Changer les clés depuis un ordinateur sain**, pas depuis celui qui est peut-être touché.

## Les personnes à prévenir

Remplissez ce tableau avant la mise en ligne.

| Qui | Quand | Comment |
| --- | --- | --- |
| Responsable du site | Tout de suite | À COMPLÉTER |
| Développeur | Tout de suite | À COMPLÉTER |
| Juriste | Dès qu'une donnée personnelle est peut-être touchée | À COMPLÉTER |
| La CNIL | **72 heures** au plus après l'avoir su, si des personnes risquent quelque chose | notifications.cnil.fr |
| Les mères et les doulas touchées | Vite, si le risque est élevé. Des données de grossesse le rendent probable | E-mail, texte relu par un juriste |
| Hostinger, Resend, Stripe, Bunny | S'il s'agit de leur compte ou de leur clé | Leur assistance |

Le délai de 72 heures est dans l'article 33 du RGPD ; prévenir les personnes, dans l'article 34. D'autres pays peuvent demander autre chose. **À VALIDER** avec un juriste.

## 1. Une clé a fui

Collée dans un message, publiée, vue sur une capture : elle est perdue, même « deux minutes ».

| Clé | Gestes, dans l'ordre |
| --- | --- |
| Stripe | Tableau de bord, « Clés API », remplacer la clé. Puis `yfd cle STRIPE_SECRET_KEY` et `yfd redemarrer site worker`. Relisez les paiements et remboursements des derniers jours |
| Événements de Stripe | Tableau de bord, « Webhooks », nouveau secret. `yfd cle STRIPE_WEBHOOK_SECRET`, puis `yfd redemarrer site worker` |
| Resend | Tableau de bord, supprimer la clé, en créer une. `yfd cle RESEND_API_KEY`, puis `yfd redemarrer`. Regardez les envois récents |
| Bunny | Nouvelle clé dans la bibliothèque. `yfd cle BUNNY_API_KEY`, puis `yfd redemarrer site worker` |
| Clé SSH | Avec une autre clé ou par la console de Hostinger : retirez sa ligne de `/home/deploiement/.ssh/authorized_keys`. Puis partie 3 : quelqu'un est peut-être entré |
| Jeton GitHub du serveur | GitHub, « Settings », « Developer settings » : supprimer. En créer un autre |
| Clé privée des sauvegardes | Celui qui a aussi un fichier `.age` peut l'ouvrir. Faites une nouvelle clé, donnez la clé publique au serveur, faites une sauvegarde, puis effacez les anciennes copies une fois la nouvelle vérifiée |
| `MESSAGE_KEY` | `yfd changer-cle-messages`, voir [securite.md](securite.md) |
| `AUTH_KEY`, `TOTP_KEY` | Avec le développeur : les changer déconnecte tout le monde, ou oblige à refaire chaque double authentification |

## 2. Un compte volé

**Une mère**

1. Elle se connecte, ouvre son compte et choisit « Déconnecter tous les autres ». Elle n'y arrive pas : son adresse e-mail est sans doute volée aussi, et doit être sécurisée d'abord.
2. Ne changez jamais une adresse à la demande d'un simple message : vérifiez que c'est bien elle, avec sa doula.

**Une doula**

1. Administration, « Doulas », sa fiche, « Arrêter son accès ». Ses connexions tombent aussitôt.
2. Confiez ses mères et ses appels à une autre doula.
3. Elle a pu lire les messages et les notes partagées de ses clientes : c'est une fuite de données. Voir le tableau des personnes à prévenir.
4. Son compte ne rouvre qu'avec une adresse e-mail sécurisée et une nouvelle double authentification.

**Un administrateur**

1. Sur le serveur : `yfd admin-arreter adresse`.
2. `yfd admin nouvelle-adresse Prénom`.
3. Administration, « Journal » : relisez remboursements, invitations, doulas arrêtées et prix changés.

**Hostinger, GitHub, Stripe ou Resend** : nouveau mot de passe, double authentification, « Déconnecter toutes les sessions », puis partie 1 pour les clés de ce compte. Un compte Hostinger volé vaut un serveur volé : partie 3.

## 3. Le serveur est compromis

Signes : un compte inconnu, un programme inconnu, des connexions SSH que personne ne reconnaît, un message de l'hébergeur.

1. **Fermez les portes.** hPanel, « VPS », « Pare-feu » : n'autorisez que le port 22, depuis votre adresse. Le site devient injoignable : c'est voulu.
2. **Gardez une image.** hPanel, « VPS », « Instantanés ». N'éteignez pas et n'effacez rien avant.
3. **Prévenez** le développeur et le juriste. L'heure où vous l'avez su lance le délai de 72 heures.
4. **Changez toutes les clés** de la partie 1, depuis un autre ordinateur. Elles étaient toutes sur ce serveur.
5. **Installez un serveur neuf**, jamais « nettoyer » l'ancien : [mise-en-ligne.md](mise-en-ligne.md).
6. **Restaurez** une sauvegarde d'**avant** l'intrusion, prise hors du serveur : [sauvegardes.md](sauvegardes.md). Les sauvegardes ne contiennent pas de programme, seulement la base et les fichiers.
7. **Déconnectez tout le monde** : une nouvelle `AUTH_KEY` s'en charge.
8. **Écrivez** ce qui a pu être lu : comptes, messages, carnets, dates de grossesse. Les messages et les carnets sont chiffrés dans la base, mais leur clé était sur la même machine : considérez-les comme lus.
9. **Prévenez** la CNIL et les personnes, avec le juriste.

## 4. Je ne peux plus entrer sur le serveur

1. hPanel, « VPS », « Terminal » : cette console n'utilise pas SSH.
2. Banni après des essais ratés : `fail2ban-client set sshd unbanip VOTRE-ADRESSE`.
3. Clé perdue : `bash /root/preparer.sh rouvrir`, remettez une clé, entrez avec elle, puis `sudo bash preparer.sh fermer`.

## Après

Dans la semaine : ce qui s'est passé, ce qui a permis l'incident, ce qui change. Le RGPD demande de garder une trace de **chaque** fuite, même celles qui ne sont pas déclarées.
