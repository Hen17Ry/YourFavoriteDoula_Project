# Mise en ligne, pas à pas

Une action à la fois. Après chacune, comparez avec le **résultat attendu**. S'il est différent, lisez « Si ça échoue » et ne passez pas à la suite.

Lecture : `VOTRE-IP` est l'adresse du serveur. Une commande marquée **ordinateur** se tape chez vous, une commande marquée **serveur** après `ssh deploiement@VOTRE-IP`.

Pourquoi le serveur est fait ainsi : [serveur.md](serveur.md). Un problème grave : [incident.md](incident.md).

---

# Phase 1 : le site privé

## A. Dans Hostinger

**1. Le VPS.** hPanel, « VPS », votre serveur. Système : **Ubuntu 24.04**, sans panneau d'administration. Pays : en Europe.
- *Attendu :* « En cours d'exécution », et une adresse IPv4. Notez-la.
- *Si ça échoue :* l'assistance de Hostinger.

**2. La console de secours.** Même page, « Terminal ».
- *Attendu :* une fenêtre noire qui répond à `whoami` par `root`. C'est votre porte de secours si SSH se ferme.
- *Si ça échoue :* ne continuez pas sans elle.

**3. Le pare-feu de Hostinger.** « VPS », « Pare-feu ». S'il est actif, autorisez : TCP 22, 80, 443, 7881 et UDP 7882, 3478. Rien d'autre.
- *Attendu :* six lignes.

**4. Les lignes DNS** de la phase 1 : [dns.md](dns.md), avec la personne qui a le domaine.
- *Attendu, sur l'ordinateur :* `dig +short essai.yourfavouritedoula.com` affiche `VOTRE-IP`.
- *Si ça échoue :* attendez une heure. Toujours rien : le nom a été écrit en entier dans hPanel, qui ajoute déjà le domaine.

## B. Vos clés, dans KeePassXC

**5. Une base KeePassXC.** Créez « YFD.kdbx », avec une longue phrase de passe. Copiez ce fichier sur une clé USB, rangée ailleurs que l'ordinateur.
- *Attendu :* le fichier s'ouvre aussi depuis la clé USB.

**6. Votre clé SSH** (ordinateur) :
```bash
ssh-keygen -t ed25519 -f ~/.ssh/yfd
```
- *Attendu :* deux fichiers, `yfd` et `yfd.pub`. Mettez une phrase de passe. Dans KeePassXC, une entrée « SSH », et le fichier `yfd` en pièce jointe.

**7. La clé des sauvegardes** (ordinateur). Installez `age` (`sudo apt install age`), puis :
```bash
age-keygen
```
- *Attendu :* une ligne `# public key: age1…` et une ligne `AGE-SECRET-KEY-1…`.
- Dans KeePassXC, entrée « Sauvegardes » : la ligne secrète dans **Mot de passe**, la publique dans **Nom d'utilisateur**. Puis tapez `clear` et fermez ce terminal.
- **Cette clé secrète ne va jamais sur le serveur**, sauf collée au moment d'une restauration. Perdue, toutes les sauvegardes le sont.

## C. Le serveur

**8. Envoyer le script** (ordinateur, dans le dossier du projet) :
```bash
scp scripts/serveur/preparer.sh root@VOTRE-IP:/root/
```
- *Attendu :* 100 %. Il demande le mot de passe root choisi chez Hostinger.

**9. Le lancer** (ordinateur) :
```bash
ssh root@VOTRE-IP
bash /root/preparer.sh
```
- Il demande votre clé **publique** : le contenu de `~/.ssh/yfd.pub`.
- *Attendu :* huit étapes, puis « Terminé. Le mot de passe SSH marche encore, exprès. »
- *Si ça échoue :* relancez la même commande. Elle reprend sans rien casser.
- **Laissez cette fenêtre ouverte.**

**10. Vérifier la clé, dans un second terminal** (ordinateur) :
```bash
ssh -i ~/.ssh/yfd deploiement@VOTRE-IP
```
- *Attendu :* vous entrez sans le mot de passe du serveur. Seule la phrase de votre clé est demandée.
- *Si ça échoue :* ne faites pas le point 11. Dans la première fenêtre, regardez `/home/deploiement/.ssh/authorized_keys`.

**11. Couper le mot de passe**, dans ce second terminal :
```bash
sudo cp /root/preparer.sh ~/ && sudo bash ~/preparer.sh fermer
```
- *Attendu :* « Le mot de passe SSH est coupé. » Sans preuve que la clé marche, le script refuse.
- *Vérification :* un troisième terminal entre avec la clé. Alors seulement, fermez la première fenêtre.
- *Enfermé dehors ?* Console du point 2 : `bash /root/preparer.sh rouvrir`.

**12. Un raccourci** (ordinateur), dans `~/.ssh/config` :
```
Host yfd
  HostName VOTRE-IP
  User deploiement
  IdentityFile ~/.ssh/yfd
```
- *Attendu :* `ssh yfd` suffit.

**13. Envoyer l'outil** (ordinateur, dans le dossier du projet) :
```bash
rsync -a --delete deploiement/ yfd:/srv/yfd/outil/
```
- *Attendu :* sur le serveur, `yfd aide` affiche une liste.

## D. Dans GitHub

**14. Envoyer le code.** Dépôt **privé**. Puis `git push`.
- *Attendu :* onglet « Actions », « Images » devient vert, en 20 à 40 minutes.
- *Si ça échoue :* ouvrez l'étape rouge. Une faille trouvée dans une image se corrige avant d'aller plus loin.

**15. Vérifier que les images sont privées.** Votre profil, « Packages » : `site` et `outils`, « Private ».

**16. Un jeton pour le serveur.** « Settings », « Developer settings », « Personal access tokens », « Tokens (classic) ». Un seul droit : **`read:packages`**. Durée : un an. Rangez-le dans KeePassXC.

**17. Le donner au serveur** (serveur) :
```bash
docker login ghcr.io -u hen17ry
```
- *Attendu :* « Login Succeeded ». Il reste sur le serveur, et ne permet que de lire vos images.

**18. Protéger le dépôt.** « Settings », « Branches », règle sur `main` : pas de « force push », pas de suppression. Et la double authentification sur votre compte.

## E. Dans Resend

**19. Le domaine d'envoi et la clé** : [emails.md](emails.md), points 1 à 4.
- *Attendu :* « Verified », avec les suivis d'ouverture et de clic **éteints**.

**20. Les événements.** « Webhooks », adresse `https://essai.yourfavouritedoula.com/api/mails/event`, avec la liste du point 6 de [emails.md](emails.md). Gardez la signature pour le point 23.

**21. L'offre.** Gratuite : 100 e-mails par jour. Assez pour les essais, **pas pour l'ouverture**. Voir [emails.md](emails.md).

## F. Installer

**22. Préparer** (serveur) :
```bash
yfd installer essai VOTRE-IP
nano /srv/yfd/essai/configuration.env      # ACME_EMAIL et ALERTES_A : votre adresse
```
- *Attendu :* « Mots de passe et clés créés. » Aucun ne s'affiche.

**23. Donner vos clés**, une par une. Rien ne s'affiche quand vous collez :
```bash
yfd cle RESEND_API_KEY
yfd cle RESEND_WEBHOOK_SECRET
yfd cle CLE_PUBLIQUE         # la ligne age1… du point 7, la publique
yfd porte                    # mot de passe du site privé
yfd manque
```
- *Attendu :* « rien, tout est là. »

**24. Démarrer.** La version est l'empreinte du commit, affichée dans « Actions » :
```bash
yfd deployer EMPREINTE
```
- *Attendu :* six étapes, puis « La version … est en ligne et répond ».
- *Si ça échoue :* le plus souvent, le DNS n'est pas prêt et le certificat ne vient pas. `yfd journaux caddy`, puis relancez la même commande.

**25. Finir :**
```bash
yfd contenus                             # contenus de départ, non publiés
yfd admin votre@adresse.fr VotrePrénom   # vous recevez une invitation
yfd glitchtip
yfd redemarrer
yfd sauvegarder                          # doit dire « bonne »
```
- *Attendu :* l'invitation arrive. À la première connexion, une application de codes est **obligatoire**.

**26. Garder les clés dans KeePassXC.** Tout de suite. Sur l'**ordinateur**, dans un terminal :
```bash
ssh yfd yfd cles | xclip -selection clipboard
```
- Dans KeePassXC, entrée « Serveur essai » : collez dans **Notes**, enregistrez. Puis videz le presse-papiers : `xclip -selection clipboard < /dev/null`. (`sudo apt install xclip` si besoin.)
- *Attendu :* une dizaine de lignes, dont `MESSAGE_KEY`.
- **Ne les mettez jamais à côté des sauvegardes.** Les deux ensemble se lisent comme un livre ouvert. Recopiez la base KeePassXC sur la clé USB.

**27. Le contrôle extérieur** et le tunnel vers les écrans : [suivi.md](suivi.md).

**28. Le redémarrage.** `sudo reboot`, puis attendez trois minutes.
- *Attendu :* le site revient seul. `yfd etat` montre tout en « healthy ».

## G. Dans Stripe, en bac à sable

**29.** « Developers », « Webhooks », adresse `https://essai.yourfavouritedoula.com/api/payments/notification`, événements du tableau de [stripe.md](stripe.md). Puis, sur le serveur :
```bash
yfd cle STRIPE_SECRET_KEY        # sk_test_ ou rk_test_ seulement : une vraie clé est refusée
yfd cle STRIPE_WEBHOOK_SECRET
yfd cle PAYMENT_PROVIDER         # stripe
yfd redemarrer site worker
```
- *Attendu :* un achat avec la carte `4242 4242 4242 4242` ouvre l'accès, et Stripe montre l'événement en « 200 ».

## H. Dans Bunny, quand les vidéos sont prêtes

**30.** Une bibliothèque Stream en Europe, avec « MP4 Fallback » et « Token Authentication » activés. Puis `yfd cle` pour `BUNNY_LIBRARY`, `BUNNY_HOST`, `BUNNY_API_KEY`, `BUNNY_TOKEN_KEY`, et enfin `MEDIA_PROVIDER` (`bunny`).
- Sans ces clés, un module reste utilisable, sans vidéo.

---

# Mettre à jour

1. Ordinateur : `git push`. Attendez que « Actions » soit vert.
2. Serveur : `yfd deployer NOUVELLE-EMPREINTE`.
- *Un échec remet l'ancienne version seul.* S'il parle de `--sans-retour`, lisez [serveur.md](serveur.md) avant de continuer.
- *Un défaut découvert après :* `yfd revenir`.

---

# Phase 2 : le site public

Seulement quand les essais de la phase 1 sont finis, et que [pret-pour-deploiement.md](pret-pour-deploiement.md) ne bloque plus rien.

**31.** Les lignes DNS de la phase 2 : [dns.md](dns.md).

**32.** Une base neuve. **Rien ne vient de la phase 1.** Le site d'essai s'arrête tout seul au point 34 ; ses données restent de côté.
```bash
yfd installer public VOTRE-IP
nano /srv/yfd/public/configuration.env
```

**33.** Refaites le point 23, avec des clés Resend neuves et l'adresse `https://yourfavouritedoula.com/api/mails/event`.

**34.** `yfd deployer EMPREINTE`, puis les points 25, 26 et 28.
- *Attendu :* le site répond, **encore derrière son mot de passe**. L'équipe peut entrer, remplir les contenus et les faire relire.

**35.** Le contrôle :
```bash
yfd publication
```
- *Attendu, au début :* une longue liste, avec qui doit faire quoi. Réglez-la dans l'administration.

**36.** Stripe : la liste « Passer en réel » de [stripe.md](stripe.md), sans rien sauter.

**37.** Ouvrir :
```bash
yfd ouvrir
```
- *Attendu :* « Le site est ouvert à tout le monde. » Tant qu'un point reste à régler, il refuse.
- *Pour refermer, à tout moment :* `yfd fermer`.

**38.** Changez l'adresse du contrôle extérieur, puis effacez les lignes DNS de l'essai.

---

# Essais sur un vrai Android et un vrai iPhone

À faire en phase 1, sur les **deux** téléphones. Android avec Chrome, iPhone avec Safari. Notez l'appareil, l'heure et ce que vous voyez.

| | Essai | Attendu | Android | iPhone |
| --- | --- | --- | --- | --- |
| 1 | Se connecter par le code reçu par e-mail | L'espace s'ouvre, et reste ouvert après avoir fermé le navigateur | ☐ | ☐ |
| 2 | Lire l'e-mail dans Gmail ou Mail, en clair puis en sombre | Logo, bouton et texte lisibles | ☐ | ☐ |
| 3 | Réserver un appel | Le code, puis l'heure confirmée | ☐ | ☐ |
| 4 | Ouvrir le fichier d'agenda | Un seul événement, à la bonne heure, avec un titre neutre | ☐ | ☐ |
| 5 | Déplacer l'appel | L'agenda suit, sans doublon | ☐ | ☐ |
| 6 | Entrer dans l'appel, en Wi-Fi | On se voit et on s'entend | ☐ | ☐ |
| 7 | Couper puis rallumer la caméra | L'image s'arrête puis revient, des deux côtés | ☐ | ☐ |
| 8 | Entrer **caméra coupée**, son seul | On s'entend | ☐ | ☐ |
| 9 | Couper le Wi-Fi **pendant** l'appel | L'appel reprend en 4G ou 5G, sans rien toucher | ☐ | ☐ |
| 10 | Un appel entier en réseau mobile | Comme en Wi-Fi | ☐ | ☐ |
| 11 | Recevoir un vrai appel téléphonique pendant l'appel vidéo | L'appel vidéo revient ensuite | ☐ | ☐ |
| 12 | Verrouiller l'écran une minute | Le son continue ou revient, sans erreur | ☐ | ☐ |
| 13 | Installer le site sur l'écran d'accueil, accepter les notifications | Le rappel, dix minutes avant, avec un texte neutre | ☐ | ☐ |
| 14 | Le rappel de la veille et celui de deux heures avant | Deux e-mails, à l'heure | ☐ | ☐ |
| 15 | Texte du téléphone agrandi au maximum | Rien ne se chevauche | ☐ | ☐ |
| 16 | `/signes-alerte`, puis appuyer sur un numéro | Le téléphone propose d'appeler | ☐ | ☐ |

Et une fois, depuis le réseau d'un hôpital ou d'une entreprise : l'appel peut être bloqué. C'est une limite connue ([serveur.md](serveur.md)).

---

# Ce que demande le serveur

Mesuré le 31 décembre 2026, avec l'installation de production complète sur un ordinateur portable (AMD Ryzen 5 3500U, 8 fils). **Pas sur le vrai serveur.**

| | Mémoire | Processeur, en part d'un cœur |
| --- | --- | --- |
| Au repos | 1,1 Go | 11 % |
| Un appel à deux | 1,1 Go | 30 %, avec une pointe à 55 % |
| 40 pages par seconde | 1,2 Go | 190 % |

| Disque | |
| --- | --- |
| Images | 1,7 Go la première fois. Trois versions gardées au plus, avec une part commune |
| Base neuve | 110 Mo |
| Mesures | 1 Go au plus |
| Journaux | 50 Mo au plus par programme |

**2 processeurs et 8 Go suffisent pour commencer.** Si chaque programme atteignait sa limite, le total serait de 7 Go : il reste peu, mais les mesures sont six fois plus basses. La mémoire monte avec les données et le temps :
comptez 2 à 3 Go en usage réel, soit une erreur possible du simple au double. Le processeur est le point le plus incertain, car un cœur de VPS est partagé avec d'autres clients. Une sauvegarde l'occupe quelques secondes ; plusieurs
appels de groupe en même temps n'ont pas été essayés. Regardez Grafana la première semaine.
