# Lignes DNS à ajouter

Le domaine `yourfavouritedoula.com` est dans le compte d'une autre personne. Ajoutez ces lignes à la main, dans hPanel, « Domaines », « DNS / Serveurs de noms ».

**Ne touchez à aucune ligne déjà présente**, surtout `MX` et `TXT` du domaine principal (`@`) : ce sont les e-mails actuels. Toutes les lignes ci-dessous ont
un autre nom, sauf la ligne `A` de la phase 2.

À remplacer : `IP-DU-SERVEUR` par l'adresse IPv4 du VPS (hPanel, « VPS », « Aperçu »). TTL : 300 pendant la mise en place, 3600 ensuite.

## Phase 1, site privé

| Type | Nom | Valeur | Raison |
| --- | --- | --- | --- |
| A | `essai` | `IP-DU-SERVEUR` | Le site d'essai |
| A | `appels-essai` | `IP-DU-SERVEUR` | Connexion aux appels vidéo |
| A | `turn-essai` | `IP-DU-SERVEUR` | Secours des appels sur un réseau fermé |

## Phase 1 et phase 2, e-mails

Ces valeurs sont **propres à votre compte Resend**. Copiez-les depuis Resend, « Domains », `envoi.yourfavouritedoula.com`. Resend montre peut-être d'autres noms que ceux-ci :
c'est toujours Resend qui a raison.

| Type | Nom habituel | Valeur | Raison |
| --- | --- | --- | --- |
| TXT | `resend._domainkey.envoi` | copier depuis Resend (`p=…`) | DKIM : signe chaque e-mail |
| MX | `send.envoi` | copier depuis Resend, priorité 10 | Reçoit les refus |
| TXT | `send.envoi` | copier depuis Resend (`v=spf1 …`) | SPF : autorise Resend à envoyer |
| TXT | `_dmarc.envoi` | `v=DMARC1; p=none;` | DMARC : consigne pour ce sous-domaine seulement. Passer à `p=quarantine` après deux semaines sans refus |

Le SPF, le MX et le DMARC du domaine principal ne changent pas.

## Phase 2, site public

| Type | Nom | Valeur | Raison |
| --- | --- | --- | --- |
| A | `@` | `IP-DU-SERVEUR` | Le site. **Remplace** la ligne `A` actuelle, s'il y en a une : notez l'ancienne valeur avant |
| A | `www` | `IP-DU-SERVEUR` | Redirigé vers l'adresse principale. Remplace un éventuel `CNAME www` |
| A | `appels` | `IP-DU-SERVEUR` | Connexion aux appels vidéo |
| A | `turn` | `IP-DU-SERVEUR` | Secours des appels |

Pas de ligne `AAAA` (IPv6) pour le moment : les appels ne sont prêts que pour IPv4. Un `AAAA` déjà présent sur `@` ou `www` enverrait une partie des visiteuses ailleurs :
dans ce cas seulement, demandez avant de le retirer.

**Lignes `CAA` :** s'il en existe une sur le domaine, elle doit autoriser `letsencrypt.org`. Sinon, aucun certificat.

## Vérifier

Depuis votre ordinateur, quelques minutes après :

```bash
dig +short essai.yourfavouritedoula.com appels-essai.yourfavouritedoula.com turn-essai.yourfavouritedoula.com
dig +short TXT resend._domainkey.envoi.yourfavouritedoula.com
dig +short MX yourfavouritedoula.com      # doit être comme avant
```

Les trois premières réponses sont l'adresse du serveur. Rien ne répond après une heure : le nom a sans doute été écrit en entier dans hPanel, qui ajoute déjà le domaine.

## Après la phase 2

Retirez `essai`, `appels-essai` et `turn-essai` une fois le site d'essai éteint.
