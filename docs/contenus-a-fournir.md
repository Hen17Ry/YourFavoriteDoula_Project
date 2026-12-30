# Contenus à fournir

Depuis l'étape 10, tout s'écrit dans l'administration. Aucun fichier à modifier.

**La liste à jour est dans « Avant de publier »** (`/admin/publication`) : ce qui manque, qui doit agir, et un lien pour le faire. `pnpm check:publication`
lit la même liste. Ce fichier dit seulement où va chaque chose. Le mode d'emploi est dans [guide-administrateur.md](guide-administrateur.md).

| Contenu | Où l'écrire | Qui relit |
| --- | --- | --- |
| Les six modules : objectif, texte, vidéo, audio, sous-titres, fiche, action, sources | « Pages et articles », « Étapes du programme ». Préparer avec [modules/modele.md](modules/modele.md) | Soignant |
| Les 27 messages de la semaine | « Pages et articles », « Messages de la semaine ». Préparer avec [messages/modele.md](messages/modele.md) | Soignant |
| Questions des deux plans, idées de questions pour un rendez-vous médical | « Pages et articles », « Informations du site ». Brouillons écrits, trois sources encore à ouvrir | Soignant |
| Articles | « Pages et articles », « Articles » | Soignant |
| Questions fréquentes, programme, déroulement d'une séance, rôle de la doula, textes de l'équipe | « Pages et articles », « Informations du site » | Soignant |
| Entreprise, paiement et remboursement | « Pages et articles », « Informations du site » | Juriste |
| Pages légales et charte | « Pages et articles », « Pages légales » | Juriste |
| Signes d'alerte | « Pages et articles ». Vérifier avec [sources-signes-alerte.md](sources-signes-alerte.md) | Soignant |
| Lieux d'écoute | « Pages et articles ». Appeler chaque numéro, avec [sources-lieux-ecoute.md](sources-lieux-ecoute.md) | Soignant |
| Textes de « Ma situation a changé » et de « Mon compte » | Dans le code. Ils se relisent dans « Pages et articles », sans s'y modifier | Soignant, juriste |
| Profil, portrait et formation d'une doula | « Mon profil », dans l'espace de la doula | Administrateur |
| Avis | « Pages et articles », « Avis », avec l'accord écrit de la personne | |
| Prix | « Prix ». Prévus, À VALIDER : 149 € en groupe et 490 € en individuel | |
| Adresse de contact, délais, durées de conservation | « Réglages » | Juriste, pour les durées |
| Récit de l'accueil | Dans le code, lié à la 3D : [textes-landing.md](textes-landing.md) | |

Les textes écrits avant l'étape 10 sont gardés dans `prisma/depart/`. `pnpm contents:prepare` les met en brouillon sur un site neuf, sans jamais toucher à un
texte déjà écrit.

Ne jamais approuver pour faire avancer la liste. Une approbation engage le nom de la personne.
