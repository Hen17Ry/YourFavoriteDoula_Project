# Suivi technique

## Ce que vous recevez

Peu d'e-mails, et chacun dit quoi faire. La liste est dans `deploiement/suivi/alertes.yml`.

| Alerte | Quand | Premier geste |
| --- | --- | --- |
| Site arrêté | 3 minutes sans réponse | `yfd etat`, puis `yfd redemarrer` |
| Envois arrêtés | 5 minutes | `yfd redemarrer worker` |
| Rappels bloqués, paiements bloqués | 15 minutes | Regarder la limite d'e-mails, puis `yfd journaux worker` |
| Sauvegarde en échec | Ratée, ou plus de 26 heures | `yfd sauvegarder` |
| Disque presque plein | Moins de 15 % libres | Voir plus bas |
| Erreurs en hausse | Plus de 10 en un quart d'heure | GlitchTip |
| Connexions anormales | Plus de 50 refus en un quart d'heure | [incident.md](incident.md) |

Une alerte se répète toutes les 3 heures si elle est urgente, toutes les 12 heures sinon. Un e-mail dit aussi quand c'est réglé.

**La limite de ce système :** il tourne sur le même serveur. Serveur éteint, plus d'alerte. Et si Resend est en panne, ces e-mails non plus ne partent pas. D'où le contrôle extérieur.

## Le contrôle extérieur

Il regarde le site de dehors et vous prévient si tout tombe. Le plus simple : **UptimeRobot**, gratuit.

1. Créez un compte, puis « New monitor », type « HTTP(s) ».
2. Adresse : `https://yourfavouritedoula.com/api/health` (ou `https://essai.yourfavouritedoula.com/api/health`). Toutes les 5 minutes.
3. Alerte par e-mail **et** par l'application sur votre téléphone.

Cette adresse répond seulement « ok ». Rien de privé ne part chez eux.

## Ouvrir les écrans

Aucun n'est sur Internet. On y va par un tunnel SSH, depuis votre ordinateur :

```bash
ssh -N -L 3001:127.0.0.1:3001 -L 8000:127.0.0.1:8000 -L 9090:127.0.0.1:9090 deploiement@IP-DU-SERVEUR
```

Le terminal reste sans rien afficher : c'est normal. Laissez-le ouvert, puis dans le navigateur :

| Adresse | Écran | Connexion |
| --- | --- | --- |
| http://localhost:3001 | Grafana : les courbes | `admin`, mot de passe `GF_SECURITY_ADMIN_PASSWORD` dans KeePassXC |
| http://localhost:8000 | GlitchTip : les erreurs | `GLITCHTIP_ADRESSE` et `GLITCHTIP_MOT_DE_PASSE` dans KeePassXC |
| http://localhost:9090 | Prometheus : mesures brutes | Aucune |

`Ctrl + C` ferme le tunnel.

## Ce que GlitchTip reçoit

Le nom de l'erreur, son code, l'endroit dans notre code, la version, le chemin de la page sans ses identifiants. **Rien d'autre** : ni message d'erreur, ni nom, ni e-mail, ni texte, ni cookie, ni jeton, ni adresse IP, ni
formulaire. Le filtre (`server/utils/error-report.ts`) reconstruit chaque envoi à partir d'une liste fermée, et un test relit ce qui part, octet par octet. Aucun enregistrement d'écran.

Seules les erreurs du **serveur** arrivent. Une erreur dans le navigateur d'une mère n'est pas envoyée : il faudrait ouvrir GlitchTip à Internet.

## Durées et mémoire

| Quoi | Gardé |
| --- | --- |
| Mesures (Prometheus) | 15 jours, 1 Go au plus |
| Erreurs (GlitchTip) | 30 jours |
| Journaux de chaque programme | 50 Mo au plus |
| Fréquentation | 13 mois, en totaux par jour |

Les mesures de mémoire de la répétition sont dans [mise-en-ligne.md](mise-en-ligne.md). Trop juste un jour ? `yfd arreter glitchtip` d'abord, puis Grafana : les alertes n'ont besoin ni de l'un ni de l'autre.

## Fréquentation

« État du service » montre des totaux sur 30 jours : pages publiques ouvertes, comptes, appels réservés, achats. Ni cookie, ni adresse, ni service extérieur. Une même personne peut compter plusieurs fois. Les articles
sont comptés ensemble : leur titre dirait de quoi une mère se soucie.

## Disque presque plein

1. `yfd etat` et `docker system df`.
2. D'anciennes sauvegardes, **déjà copiées ailleurs** : effacez les plus vieux fichiers `.age`.
3. D'anciennes images : `docker image prune`.
4. Jamais `docker volume prune` ni `docker system prune --volumes` : ce sont vos données.
