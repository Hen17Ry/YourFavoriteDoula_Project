# Contenus à fournir

Tout est dans un seul fichier : `i18n/contenus/fr.json`. Les textes longs sont dans `i18n/pages/`. `pnpm check:publication` liste ce
qui reste. Le site reste caché des moteurs de recherche tant qu’il refuse.

## Comment remplir

1. Écrire le contenu dans `value`.
2. La personne indiquée relit. Écrire son nom dans `reviewedBy` et la date dans `reviewedOn` : `"2027-01-15"`, jamais dans le futur.
3. Lancer `pnpm check:publication`.

```json
"doulaTraining": {
  "label": "Sa formation",
  "reviewer": "doula",
  "value": "[Nom de la formation], [organisme], [année]",
  "note": "Ses formations, avec l’organisme et l’année : À COMPLÉTER",
  "reviewedBy": "[Prénom Nom]",
  "reviewedOn": "2027-01-15"
}
```

Ne jamais écrire un nom ou une date de relecture pour faire passer le contrôle. Il vérifie que les cases sont remplies, pas que la
relecture a eu lieu. `reviewedBy` n’est affiché que sur les pages légales et sur les signes d’alerte.

## La doula

| Contenu | Clé | État | Qui relit | Format attendu |
| --- | --- | --- | --- | --- |
| Prénom et nom de la doula | `doulaName` | À écrire | doula | "Claire Martin" (exemple inventé) |
| Portrait de la doula : fichier et description de la photo | `doulaPortrait` | À écrire | doula | { "file": "portrait-doula.webp", "alt": "La doula, assise dans son bureau", "width": 1200, "height": 1080 }. Photo réelle, avec son accord écrit, posée dans `public/`, 200 Ko au plus |
| Texte à la première personne | `doulaIntro` | À écrire | doula | "Je suis… J’accompagne des mères depuis…" En « je », 2 à 6 phrases. Deux retours à la ligne (`\n\n`) séparent deux paragraphes |
| Son parcours | `doulaPath` | À écrire | doula | "Depuis [année], …" Seulement des faits vérifiables |
| Sa formation | `doulaTraining` | À écrire | doula | "[Nom de la formation], [organisme], [année]" |
| Ce qu’elle fait et ce qu’elle ne fait pas | `doulaRole` | À relire | doula | Deux listes de phrases courtes, déjà écrites : à relire |
| Délai de réponse | `answerDelay` | À relire | doula | "en moins de 24 h ouvrées", à confirmer ou à changer |

## Offres, programme et séances

| Contenu | Clé | État | Qui relit | Format attendu |
| --- | --- | --- | --- | --- |
| Paiement en plusieurs fois | `installments` | À relire | cliente | "Paiement en une ou trois fois", et dates des échéances |
| Contenu des six modules | `modules` | À relire | doula et soignant | Six modules déjà nommés : relire « ce que tu apprends » et « ce que tu emportes » |
| Taxes comprises dans le prix | `saleTax` | À écrire | juriste | Une phrase courte, affichée sous le prix total de la proposition |
| Déroulement d’une séance | `session` | À relire | doula | Quatre moments déjà écrits : à relire |
| Durée d’une séance de groupe | `sessionLength` | À écrire | doula | "1 h 15" (exemple) |
| Lien d’aide aux proches et réponses relues par un soignant | `later` | À relire | cliente | Confirmer que cela vient après le lancement |

### Les six modules

Chacun a sa fiche à remplir dans [`docs/modules/`](modules/modele.md), sans connaissance technique : objectif, script de la vidéo, texte, fiche à imprimer, action de la semaine, sources,
relecteur et date. La doula écrit, un soignant relit. Tant qu’un module n’est pas relu, un vrai site affiche « en préparation » et `pnpm check:publication` refuse.

### Dans l’espace administrateur, pas dans ce fichier

Le site les lit dans la base, et `pnpm check:publication` aussi. Il faut donc le lancer avec la base du vrai site.

- **Les deux prix :** dans « Offres ». Prévus, À VALIDER : 149 € en groupe et 490 € en individuel. Sans offre active, la page d’accueil n’affiche aucun prix.
- **L’adresse e-mail de contact :** dans « Réglages ». Une vraie boîte, lue par quelqu’un.
- **L’ouverture des modules :** dans « Réglages ». 3 jours avant la séance, à confirmer par la doula.
- **La durée de conservation des appels et celle des messages :** dans « Réglages », puis l’activation séparée de chaque effacement.
- **Le délai de réponse aux messages :** dans « Réglages ». 24 heures ouvrées, décidé.
- **Le nombre d’absences avant de fermer la réservation :** dans « Réglages ». Deux, décidé.

## Questions fréquentes

| Contenu | Clé | État | Qui relit | Format attendu |
| --- | --- | --- | --- | --- |
| Question fréquente : prix | `faqPrice` | À relire | doula | Réponse déjà écrite : à relire |
| Question fréquente : horaires | `faqTime` | À relire | doula | Réponse déjà écrite : à relire |
| Question fréquente : séance manquée | `faqMiss` | À relire | doula | Réponse déjà écrite : à relire |
| Question fréquente : déjà un enfant | `faqFirst` | À relire | doula | Réponse déjà écrite : à relire |
| Question fréquente : partenaire | `faqPartner` | À relire | doula | Réponse déjà écrite : à relire |
| Question fréquente : différence avec une sage-femme | `faqMidwife` | À relire | doula | Réponse déjà écrite : à relire |
| Question fréquente : changer d’avis | `faqRefund` | À écrire | juriste | "Tu as … jours pour changer d’avis. …" Écrit par le juriste |

## Entreprise et contact

| Contenu | Clé | État | Qui relit | Format attendu |
| --- | --- | --- | --- | --- |
| Nom de l’entreprise ou de la personne qui édite le site | `publisherName` | À écrire | cliente | "[Raison sociale]" ou "[Prénom Nom], entreprise individuelle" |
| Forme juridique | `publisherStatus` | À écrire | cliente | "SASU au capital de … €" ou "Entreprise individuelle" |
| Adresse postale | `publisherAddress` | À écrire | cliente | "[Numéro et rue], [code postal] [ville], [pays]" |
| Numéro d’enregistrement de l’entreprise | `publisherRegistration` | À écrire | cliente | "RCS [ville] [numéro]" ou l’équivalent du pays |
| Personne responsable de la publication | `publicationDirector` | À écrire | cliente | "[Prénom Nom]" |
| Hébergeur : nom, adresse, téléphone | `hosting` | À écrire | cliente | "[Nom], [adresse], [téléphone]", choisi à l’étape 13 |
| Médiateur de la consommation | `mediator` | À écrire | cliente | "[Nom], [adresse], [site]" |

## Suivi : rendez-vous et messages

| Contenu | Clé | État | Qui relit | Format attendu |
| --- | --- | --- | --- | --- |
| Réponses types de la doula, dont celle qui oriente vers les urgences | `replyTemplates` | À relire | soignant et doula | Trois réponses déjà écrites : un titre et un texte. Chaque doula peut ensuite modifier les siennes |
| Marche à suivre quand une doula est inquiète | `helpProcedure` | À relire | soignant et juriste | Quatre phrases courtes, déjà écrites |
| Durée de conservation des messages | `messageRetentionDays` | À écrire | juriste | Un nombre entier de jours, de 30 à 3650. La durée relue s’écrit dans « Réglages », puis l’effacement s’active à part |

## Pause et message de la semaine

| Contenu | Clé | État | Qui relit | Format attendu |
| --- | --- | --- | --- | --- |
| Textes de « Ma situation a changé » | `pauseTexts` | À relire | soignant | Relire `/espace/pause` et l’espace en pause, puis donner nom, métier et date |
| Lieux d’écoute de l’espace en pause | `listeningPlaces` | À relire | soignant | Appeler chaque numéro, avec [sources-lieux-ecoute.md](sources-lieux-ecoute.md) |
| Aide à la doula, quand une cliente est en pause | `pauseHelp` | À relire | soignant | Quelques phrases, déjà écrites |
| Prélèvements pendant une pause | `pausePayments` | À relire | juriste | La règle est écrite : à confirmer ou à changer |

**Les 27 messages de la semaine** sont à écrire : [modèle](messages/modele.md), [liste](messages/a-ecrire.md).

## Pages à faire relire

| Contenu | Clé | État | Qui relit | Format attendu |
| --- | --- | --- | --- | --- |
| Page « Mentions légales » | `legalNotice` | À relire | juriste | Page déjà écrite : à relire et à compléter |
| Page « Confidentialité » | `privacy` | À relire | juriste | Page déjà écrite : à relire et à compléter |
| Page « Conditions de vente » | `terms` | À relire | juriste | Page déjà écrite : à relire et à compléter |
| Page « Charte de la doula » | `charter` | À relire | doula et juriste | Page déjà écrite : à relire et à compléter |
| Page « Signes d’alerte » | `alertSigns` | À relire | soignant | Relire la page avec [sources-signes-alerte.md](sources-signes-alerte.md), puis donner nom, métier et date |
| Durée de conservation des appels découverte sans compte | `callRetentionDays` | À relire | juriste | Un nombre entier de jours, de 30 à 3650. Proposé : 365. Proposition seulement : la durée relue s’écrit dans « Réglages », puis l’effacement s’active à part |
| Textes des deux accords et de la suppression du compte, dans « Mon compte » | `accountTexts` | À relire | juriste | Relire les textes de « Mon compte » (`account`) |

Dans ces pages, chaque « À VALIDER » ou « À COMPLÉTER » restant bloque aussi la publication.

## Avis

Rien à fournir maintenant. La section n’existe pas à l’écran sans avis réels, donnés avec l’accord écrit de la mère.
