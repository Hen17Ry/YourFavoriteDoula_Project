# YourFavoriteDoula : cahier des charges

22 déc. 2026 · @gosssou

## 1. Le projet en bref

YourFavoriteDoula est une application web qui accompagne les femmes de la fin de grossesse aux trois mois du bébé. Elle réunit de vraies doulas, un petit groupe de mères et des outils qui organisent l’aide autour d’elles.

- **Marché :** Europe et Amérique du Nord. Lancement en français (France, Belgique, Suisse, Québec), puis en anglais.
- **Promesse :** « Prépare ton après-naissance et ne le traverse pas seule. »
- **Revenus :** programmes en groupe, accompagnement individuel, abonnement et cartes cadeaux.

## 2. Le problème

Le suivi médical surveille surtout la grossesse et le bébé. Une fois rentrée chez elle, la mère se retrouve souvent seule avec sa fatigue, ses doutes et une maison à faire tourner.

- En France, deux mois après la naissance, [16,7 % des femmes présentent des symptômes de dépression](https://www.santepubliquefrance.fr/index.php/sante-mentale/depression-et-anxiete/enquetesetudes/sante-mentale-des-femmes-en-periode-perinatale-en-france-en-2021-resultats-issus-des-enquetes) et 27,6 % de l’anxiété.
- Aux États-Unis, [une femme sur huit](https://archive.cdc.gov/www_cdc_gov/reproductivehealth/vital-signs/identifying-maternal-depression/index.html) signale des symptômes de dépression après l’accouchement.

Quatre difficultés reviennent au quotidien :

1. **Elle ne sait pas quoi préparer** pour les semaines qui suivent la naissance.
2. **Elle n’ose pas demander d’aide,** et ses proches ne savent pas quoi faire.
3. **Elle doute la nuit** et tombe sur des réponses contradictoires en ligne.
4. **Une doula coûte cher** en individuel, donc beaucoup de femmes y renoncent.

## 3. La solution

Chaque difficulté reçoit une réponse concrète, portée par une personne et non par un algorithme.

| Difficulté | Réponse |
| --- | --- |
| Ne pas savoir quoi préparer | Un programme de 6 semaines et des plans guidés à remplir |
| Ne pas oser demander | Un cercle de proches qui choisissent eux-mêmes une tâche |
| Douter la nuit | Des réponses courtes, relues par un soignant, faciles à consulter d’une main |
| Payer trop cher | Un programme en groupe, à une fraction du prix d’un suivi individuel |

### Les utilisateurs

- **La mère :** du 7e mois de grossesse aux 3 mois du bébé, premier enfant ou premier post-partum difficile.
- **Le ou la partenaire et les proches :** ils aident sans avoir à créer de compte.
- **La doula :** elle accompagne ses clientes, anime ses groupes et règle ses horaires. Elles sont plusieurs, et de plus en plus nombreuses.
- **L’administrateur :** il gère l’entreprise : doulas, appels, groupes, offres et réglages. Il ne lit jamais ce qui est intime.
- **Le soignant relecteur :** il valide les contenus de santé.

### La concurrence

L’espace le plus ouvert est francophone : un accompagnement par une doula, en petit groupe, relié à l’entourage.

| Acteur | Point fort | Prix relevé | Notre différence |
| --- | --- | --- | --- |
| [May](https://apps.apple.com/FR/app/id1503014004) | Plus de 3 000 contenus et chat avec des soignants, en français | 6,99 € ou 12,99 € par mois | Une doula attitrée, et un groupe |
| [Mila](https://apps.apple.com/app/id6761061893) | Messages illimités avec une doula certifiée, plans de naissance | De 8,99 $ à 199,99 $ selon la formule | Le français, le groupe et le cercle de proches |
| [Cradled](https://apps.apple.com/app/id6760745245) | Organisation de l’aide des proches | Gratuit avec achats intégrés, iPhone seulement | Une doula, et un accès depuis tout téléphone |
| [Doula en ligne aux États-Unis](https://www.bornbir.com/blog/virtual-doula-cost) | Suivi personnel complet | 500 à 2 000 $ le forfait | Un prix d’entrée bien plus bas |

## 4. Cas d’utilisation

Les prénoms sont fictifs. Ces sept cas servent aussi de scénarios de test.

**1. Découvrir et acheter.** Claire, enceinte de 7 mois, arrive depuis Instagram. Elle réserve un appel de 20 minutes et confirme son adresse, ce qui ouvre son espace gratuit. Après l’appel, elle paie par carte et son programme s’ouvre aussitôt.

**2. Préparer l’après.** Claire remplit son plan d’après-naissance avec son compagnon : repas, visites, nuits, personnes à appeler. Elle l’imprime et l’affiche sur le frigo.

**3. Recevoir de l’aide sans la demander.** Elle envoie un lien à sa mère et à deux amies. Chacune choisit une tâche : un repas mardi, une machine de linge jeudi. Aucune ne voit ses messages ni ses réponses personnelles.

**4. Se rassurer à 3 h du matin.** Son bébé réclame souvent le sein. Elle ouvre la réponse courte ou l’écoute en audio. Un encadré indique dans quels cas appeler un soignant.

**5. Dire que ça ne va pas.** Au point bien-être de la semaine, elle indique qu’elle va mal. L’application affiche tout de suite les aides de son pays et lui propose d’écrire à la doula.

**6. Mettre le parcours en pause.** Après la perte de sa grossesse, une cliente choisit « Ma situation a changé ». Tous les messages automatiques s’arrêtent. La doula est prévenue et la recontacte personnellement.

**7. Gérer l’activité.** L’administrateur invite une doula, lui confie un groupe de 12 places, publie un module et rembourse une cliente. La doula règle ses horaires et répond à ses clientes. Le tout sans développeur.

## 5. Fonctionnalités

La version 1.0 permet de vendre et de suivre un programme complet. La version 1.1 ajoute ce qui aide la mère entre les séances.

### Nouvelles fonctions utiles à la mère

| Réf. | Fonction | Ce qu’elle apporte | Validé quand | Version |
| --- | --- | --- | --- | --- |
| N1 | Plan de naissance et plan d’après-naissance | Elle fait ses choix au calme et les transmet à la maternité et à ses proches | Le plan se remplit en 15 minutes et s’enregistre en PDF, une à deux pages pour un plan ordinaire. Trop long, elle est prévenue et choisit | 1.0 |
| N2 | Préparer mes rendez-vous | Elle n’oublie plus ses questions devant le soignant | Elle ajoute une question en moins de 10 secondes et retrouve ses notes | 1.0 |
| N3 | Cercle de soutien | Repas, courses, linge ou garde : l’aide arrive sans qu’elle relance | Un proche prend une tâche en moins d’une minute, sans compte | 1.1 |
| N4 | À 3 h du matin | Une réponse fiable, en mode sombre, lisible d’une main ou en audio | La réponse s’affiche en deux gestes, avec les cas où consulter | 1.1 |
| N5 | Point bien-être | Trois questions par semaine l’aident à voir comment elle va | Une réponse inquiétante affiche immédiatement les aides de son pays | 1.1 |
| N6 | Offrir l’accompagnement | Un cadeau de naissance utile, seul ou à plusieurs | La bénéficiaire active son cadeau avec un code, à la date de son choix | 1.1 |

### Fonctions essentielles, version 1.0

| Réf. | Fonction | Contenu | Validé quand |
| --- | --- | --- | --- |
| E1 | Site public | Offres, prix, présentation, charte, articles | L’offre et le prix se trouvent en deux clics |
| E2 | Appel découverte | Créneaux, fuseau horaire, adresse confirmée, appel vidéo ou audio dans le site, rappels, annulation | Réservation en moins d’une minute, sans doublon. L’appel n’existe qu’une fois l’adresse confirmée |
| E3 | Paiement | Carte, une ou trois fois, reçu, remboursement | Accès ouvert en moins de 2 minutes ; un échec n’ouvre rien |
| E4 | Compte et étape | Connexion par lien reçu par e-mail, date prévue, pays | Elle corrige ou supprime ses données seule |
| E5 | Programme | Vidéo, audio, fiche et progression pour six modules | Elle reprend où elle s’est arrêtée, sur tout appareil |
| E6 | Séances et rendez-vous | Calendrier, salle d’appel dans le site, ajout à son agenda, nombre de rendez-vous restants | Le solde baisse une seule fois par rendez-vous tenu. L’appel marche sur téléphone, avec un réseau faible |
| E7 | Questions à la doula | Messages écrits, délai de réponse affiché | Chaque écran rappelle que ce n’est pas un service d’urgence |
| E8 | Message de la semaine | Conseil lié à l’étape, par e-mail ou notification | Le bon contenu part la bonne semaine |
| E9 | Pause du parcours | Bouton « Ma situation a changé » | Tous les envois automatiques s’arrêtent sur-le-champ |
| E10 | Signes d’alerte | Page publique avec les numéros d’urgence par pays | Accessible depuis chaque écran et relue par un soignant |
| E11 | Espaces doula et administrateur | Doula : appels, clientes, groupes, horaires, messages. Administrateur : doulas, appels, groupes, offres, ventes, contenus, réglages, journal | Un groupe entier se gère sans développeur, et une doula ne voit que ce qui la concerne |

**Les six modules :** préparer l’après, le corps qui récupère, nourrir bébé, sommeil et organisation, émotions et entourage, place du partenaire.

### Prévu pour la suite

| Fonction | Intérêt | Pourquoi attendre |
| --- | --- | --- |
| Récit de naissance guidé | Mettre des mots sur l’accouchement | Demande un cadre d’accompagnement solide |
| Kit de reprise du travail | Aborder la fin du congé sereinement | Règles différentes dans chaque pays |
| Suivi des tétées et du sommeil à la voix | Noter sans poser bébé | Déjà bien couvert par d’autres applications |
| Assistant IA | Trouver plus vite une réponse | Exige une base de réponses validées et des garde-fous |

Ne sont pas prévus : applications iOS et Android natives, forum ouvert et badges.

## 6. Modèle économique

Le programme en groupe est le produit principal : il coûte moins cher à la mère et rapporte environ deux fois plus par heure de travail que l’individuel.

| Offre | Contenu | Prix à tester | Net par heure de doula |
| --- | --- | --- | --- |
| Gratuit | Appel découverte, signes d’alerte, articles, modèle de plan | 0 € | Sert à attirer |
| Programme en groupe | 6 séances, 6 modules, questions écrites, 8 à 12 femmes | 149 € par personne | 96 €, pour 10 femmes |
| Accompagnement individuel | 5 rendez-vous de 1 h 30 et tout le programme | 490 € | 43 € |
| Abonnement après le programme | Réponses, cercle, deux heures de direct par mois | 12 € par mois | Selon le nombre d’abonnées |
| Carte cadeau | Toute offre, payée par un ou plusieurs proches | 50 € et plus | Comme l’offre choisie |

### Exemple de première année

Avec 6 groupes de 10, 20 suivis individuels et 30 abonnées pendant 6 mois, le chiffre d’affaires atteint 20 900 €.

| Poste | Montant |
| --- | --- |
| Programmes en groupe | 8 940 € |
| Suivis individuels | 9 800 € |
| Abonnements | 2 160 € |
| Frais de paiement, 3 % | − 627 € |
| Hébergement et outils | − 1 200 € |
| Relecture par un soignant | − 1 000 € |
| Publicité et partenariats | − 3 000 € |
| **Reste avant impôts, développement et rémunération** | **15 073 €** |

Ce reste correspond à 334 heures de travail de la doula, soit 45 € par heure. Il ne couvre pas à la fois sa rémunération et le développement : la première année sert à prouver le modèle. Les prix, volumes et coûts sont des hypothèses, à valider avec un premier groupe payant.

### Comment trouver les clientes

1. Partenariats avec des sages-femmes, professeures de yoga prénatal et boutiques de naissance.
2. Contenus courts sur Instagram, TikTok et Pinterest, centrés sur l’après-naissance.
3. Cercle de soutien : chaque cliente fait découvrir la marque à plusieurs proches.
4. Carte cadeau, proposée pour les listes de naissance.

### Relais de croissance

- **Plus de doulas :** plusieurs doulas dès la version 1.0. Commission de 15 à 20 % envisagée sur chaque accompagnement, à décider.
- **Entreprises et mutuelles :** programme offert aux salariées ou aux assurées, facturé à l’organisation.

## 7. Technologie

L’application est développée sur mesure en TypeScript, avec Nuxt sur Node.js, PostgreSQL et Redis, et déployée sur un VPS Hostinger. Les briques sensibles ou longues à construire, comme le paiement et la vidéo, sont confiées à des services spécialisés.

*Diagram: Une seule application relie la mère, ses proches, les doulas et l’administrateur (architecture de la V1)*

+ Mère · Programme, plans, questions
+ Proches · Voient seulement les tâches
+ Doula · Ses clientes, ses groupes, son agenda
+ Administrateur · Doulas, appels, groupes, offres, réglages
+ Application Nuxt sur Node.js (écrans et API) · Site public, espace mère, lien du cercle, espace doula, espace administrateur · Vérifie les droits et les paiements avant chaque accès
+ Données (VPS Hostinger)
  + PostgreSQL : données durables
  + Comptes, programmes, plans
  + Cercle, messages, achats
  + Agenda et réservations
  + Redis : sessions et envois
  + Sauvegarde hors du serveur
+ Services connectés
  + Paiement · Stripe : carte et cadeaux
  + Visio · LiveKit, installé chez nous. Lien de la doula en secours
  + Vidéo · Lecture protégée, audio
  + Envois · E-mail et notifications web
+ Mère → Application Nuxt sur Node.js (écrans et API)
+ Proches → Application Nuxt sur Node.js (écrans et API)
+ Doula → Application Nuxt sur Node.js (écrans et API)
+ Administrateur → Application Nuxt sur Node.js (écrans et API)
+ Application Nuxt sur Node.js (écrans et API) → Données (VPS Hostinger)
+ Application Nuxt sur Node.js (écrans et API) → Services connectés

| Besoin | Choix | Raison |
| --- | --- | --- |
| API et logique métier | Serveur intégré de Nuxt (Nitro), Node.js, TypeScript | Code rangé en modules : comptes, paiements, programmes, cercle |
| Interface | Nuxt (Vue.js), Tailwind CSS | Pages publiques bien référencées, écrans et API dans un seul projet |
| Base de données | PostgreSQL avec Prisma | Fiable pour les paiements et les liens entre données ; évolutions du schéma suivies |
| Connexion et sessions | Redis | Sessions rapides, liens de connexion à usage unique, blocage des tentatives répétées |
| Tâches automatiques | BullMQ, sur le même Redis | Rappels et messages envoyés en arrière-plan, relancés en cas d’échec |
| Déploiement | VPS Hostinger, Docker Compose, Caddy, GitHub Actions | Même installation partout, HTTPS automatique, mise à jour simple |
| Paiement | Stripe Checkout | Paiement en une ou trois fois et remboursements, sans stocker de carte. Page hébergée par Stripe. Les échéances sont lancées par l'application, pas par un abonnement. Bac à sable depuis décembre 2026, détail dans [stripe.md](stripe.md) |
| Rendez-vous | Réservation simple, dans l’application | Données gardées chez nous, politique de sécurité (CSP) intacte, même calendrier pour les rendez-vous des clientes. Décidé en décembre 2026, à la place de Cal.com |
| Vidéo | Mux ou Bunny Stream | Liens temporaires ; le VPS ne porte pas la charge des vidéos |
| Appels vidéo | LiveKit, logiciel libre, installé sur notre serveur | Le son et l’image ne passent par aucune autre entreprise. Décidé en décembre 2026, détail dans [appels-video.md](appels-video.md) |
| E-mails | Brevo ou Resend | Envois automatiques et suivi des erreurs |
| Langues | Nuxt i18n | Français au lancement, anglais sans réécriture |
| Tests et suivi | Playwright, Sentry | Parcours d’achat testé à chaque mise à jour, erreurs signalées |

**Format web installable (PWA).** Un seul code suffit pour iPhone, Android et ordinateur. Sur iPhone, les notifications exigent d’ajouter l’application à l’écran d’accueil : l’e-mail reste donc le canal principal.

### Hébergement et évolution

Il faut un VPS : Hostinger [ne prend pas en charge PostgreSQL et Redis](https://www.hostinger.com/support/9581774-is-redis-supported-at-hostinger/) sur ses offres web et cloud. Le serveur est à choisir [en France, en Allemagne ou en Lituanie](https://www.hostinger.com/support/?p=1555), pour garder les données dans l’Union européenne.

Au lancement, tout tient sur un seul serveur, par exemple l’offre KVM 2. Avec des groupes en vidéo ou l’enregistrement, il en faut un plus grand : voir [appels-video.md](appels-video.md). On n’ajoute de la puissance que lorsque l’usage le demande :

1. **Lancement :** un VPS avec l’application Nuxt, PostgreSQL et Redis.
2. **Serveur souvent chargé :** passage à une offre VPS supérieure, sans changer le code.
3. **Base de données trop sollicitée :** PostgreSQL déplacé sur son propre serveur.
4. **Forte croissance :** plusieurs copies de l’application. Les sessions étant dans Redis, une cliente reste connectée quelle que soit la copie qui répond.

Pas de microservices ni de Kubernetes : un seul projet Nuxt, découpé en modules, suffit largement.

### Données principales

| Table | Contenu | Visible par |
| --- | --- | --- |
| `users` | Rôle, langue, pays, fuseau horaire | La personne, la doula |
| `journeys` | Date prévue ou de naissance, étape, pause | La mère, la doula |
| `offers`, `cohorts` | Offres, groupes, dates, places | Tout le monde |
| `orders`, `gifts` | Paiements, remboursements, codes cadeaux | L’acheteuse, la doula |
| `modules`, `progress` | Contenus et avancement | Les clientes de l’offre |
| `appointments` | Rendez-vous et solde | La mère, la doula |
| `rooms`, `room_members` | Présence, début et fin d’un appel | Personne à l’écran ; la mère, dans son export |
| `call_questions` | Questions préparées pour un appel. Textes chiffrés | La mère ; sa doula, seulement les questions partagées |
| `recordings` | Son d’un rendez-vous, chiffré. Éteint au départ | La mère et sa doula. Jamais l’administrateur |
| `messages` | Questions et réponses | La mère, la doula |
| `plans`, `medical_visits`, `notebook_shares` | Plans, rendez-vous médicaux et partages. Textes chiffrés | La mère ; sa doula actuelle, pour chaque élément partagé. Jamais l’administrateur |
| `circles`, `tasks` | Proches invités et tâches | La mère et son cercle |
| `checkins` | Réponses au point bien-être | La mère ; la doula si elle partage |
| `answers` | Réponses, relecteur, date de relecture | Les clientes |

« La doula » veut dire sa doula : celle de l’appel, du groupe, de l’inscription ou du message. Une autre doula ne voit rien. L’administrateur voit les offres, les groupes, l’heure et le prénom des appels, et le nombre de clientes. Le tableau complet des droits est dans [securite.md](securite.md).

### Rôles et doulas

- Un compte a un seul rôle : mère, doula ou administrateur. Une personne qui fait les deux utilise deux comptes.
- L’administrateur ne lit ni messages, ni plans, ni notes, ni dates de grossesse. Il ne peut pas se connecter à la place de quelqu’un.
- Une doula est invitée, active ou désactivée. Elle n’est réservable qu’après sa double authentification et ses horaires. Son lien visio de secours est facultatif.
- Désactiver une doula coupe son accès tout de suite et garde l’historique. Ses appels, groupes et clientes sont confiés à une autre.
- Une nouvelle doula ne lit jamais les anciens messages sans l’accord de la mère.
- Il reste toujours au moins un administrateur actif. Le premier est créé par une commande sur le serveur.

### Règles de développement

- L’appel découverte est obligatoire avant l’achat. La doula de l’appel envoie une proposition, valable 7 jours, sans fixer de prix.
- Suivi individuel : la doula de l’appel accompagne la mère. Groupe : c’est la doula du groupe, même si une autre a fait l’appel.
- L’accès s’ouvre uniquement après confirmation du prestataire de paiement côté serveur. Un même événement reçu deux fois ne crée qu’un achat.
- Trois échéances : le jour de l’achat, puis à 30 et 60 jours. Un retard suspend le programme après 7 jours et deux rappels, jamais le compte ni les notes.
- Les droits sont contrôlés par le serveur à chaque requête, pas seulement à l’écran.
- Le lien du cercle est impossible à deviner, révocable, et n’affiche aucune donnée personnelle.
- Trois environnements séparés : développement, test et production.
- Page d’accueil de moins de 500 Ko, textes contrastés et vidéos sous-titrées.
- Capacité visée : 1 000 comptes et 100 utilisatrices simultanées.

* PostgreSQL et Redis ne sont jamais accessibles depuis Internet.
* PostgreSQL garde toutes les données importantes. Si Redis est vidé, les clientes se reconnectent, sans rien perdre d’autre.
* La sauvegarde quotidienne est chiffrée et copiée hors du VPS. Une panne du serveur ne doit pas emporter les données.

## 8. Sécurité et cadre légal

La doula apporte un soutien émotionnel et pratique. Elle ne pose aucun diagnostic et ne commente ni traitement ni résultat d’examen.

### Protection de la mère

- Chaque contenu de santé affiche le nom du soignant relecteur et la date de relecture.
- Rien dans l’application n’encourage à retarder ou à refuser un soin.
- Le point bien-être n’est pas un test médical et ne donne aucun score.
- Une réponse inquiétante affiche les secours sans attendre la doula. Aux États-Unis, par exemple, la [ligne nationale de santé mentale maternelle](https://mchb.hrsa.gov/national-maternal-mental-health-hotline) répond 24 h/24.
- Les numéros d’urgence sont vérifiés pour chaque pays avant son ouverture, puis tous les six mois.

### Données personnelles

Une date d’accouchement ou une réponse sur le moral peut être une donnée de santé. L’application en collecte le moins possible et ne demande aucun dossier médical.

- Consentement clair et distinct pour les données sensibles et pour la publicité.
- Aucune donnée de santé transmise aux outils publicitaires ou statistiques.
- Export et suppression du compte en libre-service.
- Double authentification pour les doulas et les administrateurs, chiffrement et sauvegarde quotidienne.

### Points à valider par un juriste

| Zone | À vérifier avant l’ouverture |
| --- | --- |
| Suisse | Pays probable de l’entreprise : loi fédérale sur la protection des données, représentant dans l’Union européenne, TVA |
| Union européenne | RGPD, droit de rétractation, TVA sur les services en ligne |
| France | Besoin d’un hébergeur certifié HDS ; si c’est le cas, vérifier que Hostinger l’est, sinon changer d’hébergeur |
| Québec et Canada | Lois sur la vie privée et exigences de langue |
| États-Unis | Lois des États sur les données de santé, comme celle de Washington, et assurance responsabilité |

Le cadre américain évolue vite : la FTC a [retiré en septembre 2026](https://ebglaw.com/health-law-advisor/ftc-reverses-course-on-health-app-privacy) sa position de 2021 sur les applications de santé. C’est une raison de plus d’ouvrir les États-Unis en second.

## 9. Plan de développement

Les étapes, leur ordre et leur état sont dans [plan.md](plan.md), qui fait foi.

L’estimation de départ était de 88 jours pour un développeur-designer : 68 pour la version 1.0, puis 20 pour la 1.1. Elle ne comprenait ni la production des vidéos, ni l’espace administrateur et l’accueil de plusieurs doulas, ajoutés en décembre 2026.

Avant l’ouverture des ventes en ligne, une doula vend et anime un premier groupe avec une visio et des fiches PDF. Les retours de ces clientes corrigent le produit avant que tout soit codé.

### Conditions d’acceptation

- [ ] Tous les critères « Validé quand » sont vérifiés sur iPhone, Android et ordinateur
- [ ] Les sept cas d’utilisation se déroulent sans aide
- [ ] Cinq femmes de la cible réservent et paient seules
- [ ] Un paiement réel et un remboursement réussissent
- [ ] Une restauration de sauvegarde a été testée
- [ ] Les contenus de santé sont relus et les textes légaux validés

### Objectifs à 90 jours

| Indicateur | Cible |
| --- | --- |
| Appels découverte | 60 |
| Appels suivis d’un achat | 25 %, soit 15 clientes |
| Modules terminés | 60 % |
| Clientes qui recommandent le programme | La moitié |
| Réponse de la doula | Moins de 24 h ouvrées |

## 10. Décisions à prendre

1. Qui sont les premières doulas, et quelle formation peuvent-elles présenter ?
2. Dans quel pays l’entreprise est-elle enregistrée ? En Europe, sans doute en Suisse. Le prestataire de paiement demande une entité dans un pays pris en charge.
3. Quel soignant relit les contenus ?
4. Le lancement en français d’abord convient-il, ou l’anglais est-il prioritaire ?
