# E-mails

Le site écrit ses e-mails de la même façon partout. Seul le service d'envoi change.

| Où | `MAIL_PROVIDER` | Ce qui se passe |
| --- | --- | --- |
| Cette machine, `pnpm essai`, tests | `smtp` (par défaut) | Tout reste dans Mailpit : http://127.0.0.1:8025 |
| Serveur | `resend` | De vrais e-mails, depuis `envoi.yourfavouritedoula.com`, région Irlande |

Les tests et `pnpm essai` forcent `smtp`, même si `.env` demande autre chose : leurs adresses sont inventées.

## Mettre en place

1. Dans Resend : **Domains**, **Add domain**, `envoi.yourfavouritedoula.com`, région **Ireland (eu-west-1)**. Laissez **Open tracking** et **Click tracking** éteints.
2. Resend affiche des lignes DNS. Recopiez-les comme dans `docs/dns.md`. Elles concernent toutes le sous-domaine `envoi` : les e-mails du domaine principal ne changent pas.
3. Attendez que Resend affiche **Verified**.
4. **API Keys**, **Create** : droit **Sending access**, limité à ce domaine. Copiez la clé dans `RESEND_API_KEY`, dans `.env`. Ne l'envoyez à personne.
5. Lancez `pnpm mail:essai votre@adresse.fr`. Un seul e-mail part. La commande n'utilise pas la base et n'affiche jamais la clé.
6. Sur le serveur seulement : **Webhooks**, adresse `https://…/api/mails/event`, événements `email.bounced`, `email.complained`, `email.suppressed`, `email.failed` et `email.delivered`. La signature va dans `RESEND_WEBHOOK_SECRET`.

Vérifiez l'e-mail d'essai dans Gmail, Outlook et Apple Mail, en clair et en sombre : logo, bouton, texte.

## Ce que Resend voit

**Même avec la région Irlande, Resend garde les comptes, les adresses et le contenu des e-mails aux États-Unis, 30 jours.** Chaque modèle a donc été relu. Un test refuse tout mot de grossesse, de santé, de bébé ou de carnet dans les textes.

| Modèle | Ce qui a changé |
| --- | --- |
| Message de la semaine | L'e-mail dit seulement qu'il est arrivé. Le texte se lit dans l'espace |
| Mot de la doula, après un appel ou avec une annulation | Il se lit dans l'espace, 30 jours, puis il s'efface |
| Appel, côté doula | Plus de prénom |
| Appel par téléphone | Plus de numéro |
| Reçu | Numéro, montant et date. Plus le nom de la formule |
| Pause d'une cliente, à la doula | « Il y a du nouveau », sans dire quoi |

Restent dans l'e-mail : l'adresse, le prénom de la personne, celui de sa doula, l'heure d'un rendez-vous, un montant. Et le nom du site : il dit à lui seul de quel genre de service il s'agit. Ce point est dans `docs/dossier-juriste.md`.

## Règles

- **Un envoi, une fois.** Chaque message porte un numéro stable. Après une panne, il est renvoyé avec le même numéro, et Resend ne l'envoie pas deux fois (24 heures).
- **Les codes d'abord.** Ils partent du site, sans passer par la file. Le worker se limite à 5 envois par seconde, la moitié de ce que Resend accepte.
- **Limite.** À 80 % du jour ou du mois, chaque administrateur reçoit un e-mail, une fois par jour. À 90 %, seuls les codes et les alertes de sécurité partent. Le reste attend et repart seul, sauf si son heure est passée.
- **Limites réglées :** `MAIL_DAILY_LIMIT` (100) et `MAIL_MONTHLY_LIMIT` (3 000), celles de l'offre gratuite. L'offre payante « Pro » coûtait 20 dollars par mois pour 50 000 e-mails, sans limite par jour, en décembre 2026 : vérifiez le prix, puis changez ces deux nombres. 0 : aucune limite.
- **Refus.** Une adresse qui refuse n'arrête pas la file. Elle se voit dans « E-mails et rappels », « Envois et réponses ». Une plainte arrête aussi le message de la semaine.
- **Réponses.** L'adresse se règle au même endroit. Vide : l'adresse de contact.
- **Logo :** joint au message, pas chargé depuis le site. Personne ne sait si l'e-mail a été ouvert. Il se refait avec `npx tsx scripts/mail-logo.ts`.

## Pas vérifié

- Aucun vrai e-mail n'est parti pendant le développement. Le rendu a été regardé dans Chromium, pas dans Gmail, Outlook ni Apple Mail.
- L'invitation d'agenda (`.ics`) passe chez Resend en pièce jointe. Sa documentation ne dit pas si Gmail affichera ses boutons « Oui / Non ». Essai prévu dans `docs/mise-en-ligne.md`.
