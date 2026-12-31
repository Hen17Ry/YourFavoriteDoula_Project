# Design

Règles permanentes des interfaces. Elles complètent le cahier des charges et s'appliquent à toutes les
étapes. Direction choisie : **La façade**, visible sur la page d'accueil.

## Identité

- **Le nom s'écrit YourFavoriteDoula,** en un mot, sans « u » dans Favorite.
- **Le rose pastel est la couleur de la marque.** Les autres pastels l'accompagnent. Textes et actions
  sont en prune foncé.
- **Ton chaleureux, calme et adulte.** Le rose reste adulte : jamais du rose
  partout, toujours avec du prune et de la craie. Phrases courtes. Les pages publiques et les contenus
  tutoient ; la connexion, les espaces et les e-mails disent « vous ».
- **Contraste mesuré, jamais supposé** (WCAG 2.2 AA) : 4,5 pour le texte ; 3 pour le grand texte, les
  bords de champ, les icônes utiles et le contour de focus.
- Le sens ne passe jamais par la couleur seule : toujours un mot ou une forme en plus.
- **Deux polices au maximum,** avec du caractère, une licence qui autorise l'usage commercial, et
  servies par notre site.
- **Une seule famille d'icônes :** Phosphor, style « regular », licence MIT. Jamais d'emoji comme icône.
- Aucune image protégée. Aucune photo présentée comme une vraie cliente.

## Logo

La doula enveloppe la mère, qui enveloppe l'enfant ; à droite, les trois mots. On voit un seul cœur. Les
originaux sont dans `design/references/logo/`, les fichiers servis dans `public/logo/`. Ils sont
affinés par `design/outils/logo.py` : mêmes formes, épaisseurs régulières, tracés plus légers.

| Fichier | Usage |
| --- | --- |
| `coeur-rose.svg` | À partir de 120 px de haut |
| `coeur-prune.svg` | De 64 à 120 px de haut : mots plus lisibles |
| `coeur-fond-fonce.svg` | Sur un fond prune |
| `navbar.svg` | Navbar, pied de page, en-têtes de l'application. 28 px de haut au minimum |
| `symbole.svg`, `icone.svg`, `favicon-*` | Icône d'application, onglet à 16 et 32 px |
| `coeur-une-couleur.svg`, `navbar-une-couleur.svg` | Tampon, impression en noir et blanc, gravure |

- Fond transparent, nom accessible « YourFavoriteDoula ». Alternative vide si le nom est écrit à côté.
- En ligne, l'espace entre le symbole et le nom vaut 116 unités, le double de l'original, et le symbole est
  réduit d'un cinquième. Ces deux réglages sont dans `logo.py` : ne pas les corriger dans une page.
- Autour du logo, un espace vide égal à la tête de la doula. Rien ne le touche.
- Le logo rose se pose sur craie, rose pêche, lilas ou beurre, jamais sur le rose principal.
- Ne pas étirer, tourner, recolorer, ajouter de contour ou d'ombre, ni séparer les trois personnages.

## Couleurs

Variables dans `app/assets/css/marque.css`, seule source du site et des maquettes. **Jamais de noir. Jamais de texte courant rose sur fond
clair, ni de texte blanc ou craie sur le rose.** Contrastes calculés avec la formule WCAG :

| Nom | Valeur | Rôle | Texte prune | Texte craie |
| --- | --- | --- | --- | --- |
| Rose | `#EC93AB` | **Principal** : appuis, traits, détails | 5,6 | 2,2, interdit |
| Rose clair | `#F4B4C3` | Élément actif, réponse de la doula | 7,3 | 1,7, interdit |
| Rose pêche | `#F9D3CF` | Navbar à l'aube, grandes surfaces | 9,1 | 1,3, interdit |
| Aube | `#FDEEEA` | Fond léger de l'application | 11,1 | |
| Craie | `#FFFBF6` | Fond de lecture, texte des boutons | 12,2 | |
| Prune | `#3A2E4A` | Textes, boutons, bords de champ | | 12,2 |
| Prune clair | `#54436B` | Bouton survolé | | 8,5 |
| Lilas | `#D9CFF0` | Secondaire : la nuit du récit | 8,5 | |
| Bleu brume | `#CFE0F2` | Secondaire : volets, cadres | 9,3 | |
| Abricot | `#FBD3B9` | Secondaire : lumière de la lampe | 9,1 | |
| Beurre | `#FBEBBE` | Secondaire : lumière, message de Léa | 10,6 | |
| Sauge | `#D3E5D3` | Secondaire : accent naturel | 9,5 | |
| Lilas profond | `#A99CD0` | Traits décoratifs, jamais de texte | 5,0 | |

- Le rose ne suffit jamais seul comme bord utile sur fond clair (2,2) : le prune porte l'information.
- **Dans le récit,** la nuit est lilas. Le rose arrive avec l'aube et domine le matin.
- La lumière va toujours de l'abricot vers le beurre, comme une lampe derrière un rideau. Elle signale ce
  qui est actif ou nouveau.
- **Formes :** fenêtres, volets, montants épais, angles droits.
- **Bouton :** une fenêtre au haut cintré, posée sur son appui rose (`.btn`). La même forme partout.
- **Bulle :** réservée aux vrais messages. Beurre pour Léa, rose clair pour la doula, pointillés pour un
  message jamais envoyé.
- **Navbar :** posée dans le ciel en haut de page, puis de la pierre de l'immeuble : lilas la nuit, rose à
  l'aube, craie dans les sections. Toujours opaque. Une petite fenêtre s'allume devant la section lue.
  Son bord reprend la corniche et ses petits blocs.
- **Police :** Familjen Grotesk, pour les titres et le texte.

## À éviter

Ces choix donnent un rendu généré automatiquement :

- Dégradés violets ou bleus, effet verre, halos lumineux
- Grilles de trois cartes identiques, tout centré, cartes dans des cartes
- Mêmes arrondis et mêmes ombres partout
- Titres vagues, faux avis, faux chiffres, faux logos
- Animations sans but
- Petit titre en capitales au-dessus de chaque section, flèche à la fin de chaque bouton
- Personnages plats sans visage, comme dans les banques d'images

## Écrire

- On lit la phrase à voix haute. Si personne ne la dirait à une amie, on la réécrit.
- Une idée par phrase, 15 mots environ. Un titre dit ce qu'on va trouver. Ni jeu de mots, ni publicité, ni
  pitié. Tous les textes et leurs raisons : [textes-landing.md](textes-landing.md).
- Texte courant de 17 px au minimum sur mobile, 18 px sur ordinateur, 65 caractères par ligne au plus.
- **Léa** est un personnage fictif. Le pied de page le dit. On suit son histoire dans tous les écrans.
- Un bouton dit ce qui va se passer : « Recevoir mon lien », pas « Valider ».
- Une action garde le même nom du début à la fin.
- Une erreur dit ce qui s'est passé et quoi faire. Elle n'accuse jamais la mère.
- Un écran vide propose la première chose à faire.
- Pas de conseil médical. Un texte de santé non relu porte « À VALIDER ».

## Application et tableaux de bord

- **Une action principale par écran.** La mère voit d'abord ce qui compte aujourd'hui, pas des
  statistiques.
- Cinq entrées au plus en bas de l'écran sur téléphone, utilisables d'une main. Le reste est dans « Plus ».
- Trois clics au plus depuis l'accueil pour une tâche courante.
- Si un écran demande une phrase d'aide, on simplifie l'écran.
- Le lien « Signes d'alerte » est présent sur chaque écran.
- Zones tactiles de 44 pixels au minimum. Texte de 17 pixels au minimum, sauf étiquettes de navigation.
- L'ordre à l'écran, l'ordre de lecture et l'ordre du clavier sont les mêmes.
- Animations de 200 ms environ, en réponse à un geste. L'immersion est réservée à la landing page.

**Tous les états sont dessinés**

| État | Règle |
| --- | --- |
| Vide | Une phrase et une action |
| Chargement | La place du contenu est réservée, rien ne bouge à l'arrivée |
| Erreur | Le message est près du problème, la saisie est conservée |
| Succès | Une confirmation avec les mêmes mots que le bouton |
| Désactivé | Rare, avec la raison écrite à côté |

**Principes retenus de produits reconnus.** On garde l'idée, jamais un écran, une illustration ou une
marque.

- Airbnb : l'essentiel d'abord, les détails sur demande
- Stripe : des formulaires courts, des erreurs précises au bon endroit
- Linear : peu d'éléments, une hiérarchie nette, des réponses immédiates
- Headspace : un ton calme et une seule proposition à la fois
- Apple : une idée par écran, beaucoup d'espace

## Connexion

- Deux moitiés : le formulaire à gauche sur craie, la fenêtre au clair de lune à droite (`public/espaces/fenetre.svg`). Sur
  téléphone, le dessin disparaît. Composant `AuthWindow`.
- Deux choix côte à côte, toujours visibles : « Me connecter » et « Créer mon compte » (`AuthDuo`). L'inscription ne demande jamais un rôle.
- Le code : six cases dessinées derrière **un seul** champ. Le collage, le remplissage automatique et le
  lecteur d'écran marchent sans rien ajouter.
- Une erreur de saisie s'écrit sous le champ, qui reprend le focus. Un état qui bloque remplace l'écran :
  ce qui s'est passé, et une seule action (`AuthState`).
- Ne jamais dire « ce compte n'existe pas », ni « cette adresse a déjà un compte » : seul l'e-mail le dit.
- Une page ouverte depuis l'e-mail d'une mère en pause n'a ni dessin ni logo (`plain`).

## Landing page

Page d'accueil, à l'adresse `/`. Récit continu en 3D :
**« De la nuit au matin »**. Découpage dans [recit-facade.md](recit-facade.md), licences dans
[ressources.md](ressources.md).

1. 3 h 12, Léa ne dort pas
2. On l'a préparée à l'accouchement, pas à l'après
3. Tout le monde demande des nouvelles du bébé
4. Elle écrit à sa doula
5. À la même heure, d'autres mères sont réveillées
6. 8 h 40 : sa doula a répondu. Semaine après semaine, elle n'est plus seule
7. « Toi aussi, tu as le droit d'être accompagnée. » Réserver

**La doula répond le matin, jamais la nuit.** Aucune image ni phrase ne laisse croire à une réponse
immédiate ou à une aide d'urgence.

Autour du récit, la page est complète : difficultés et réponses, programme, étapes, doula, application,
groupe, offres, questions, rue et liens. Chaque section est un endroit de l'immeuble.

- Une section commence par quelque chose qui vient de la précédente. Jamais deux sections de suite avec
  la même composition. Un seul défilement horizontal dans la page, et seulement sur grand écran.
- Plus on avance, plus la page devient claire et pratique.
- Un seul canvas. Les sections de lecture utilisent des images calculées dans Blender (`FacadeImage`).
- Ni voile ni rectangle derrière les textes du récit : ils se posent dans le ciel, dans la brume ou sur un
  mur calme. Seuls les messages ont une forme, celle d'une bulle.
- Le matin est rose, avec des pastels nets autour. Jamais beige.
- La section des avis n'affiche rien tant qu'il n'existe pas d'avis réels.
- Un contenu que nous n'avons pas porte « À COMPLÉTER » ou « À VALIDER » à l'écran, en développement seulement (`ContentMark`).
- La lumière et les couleurs évoluent avec le défilement, de la nuit vers les pastels.
- Émotion juste, sans dramatiser ni faire peur.
- Le défilement reste naturel. La scène tient en place avec `position: sticky`, sans l'option `pin`.
- Le bouton de réservation est toujours accessible. Il ne cache jamais le texte d'une scène fixe.
- Contenu lisible sans JavaScript. Version calme si `prefers-reduced-motion` est actif. Les deux
  passent par la même règle CSS : `(scripting: enabled) and (prefers-reduced-motion: no-preference)`.
- Version mobile pensée à part et plus légère.
- En HTML, animer seulement `transform` et `opacity`. Le reste se passe dans la scène 3D.
- **Trois niveaux :** complet, léger, images fixes. La qualité baisse seule si l'animation ralentit.
  Choix dans `app/facade3d/qualite.ts`. `?qualite=legere` force un niveau.
- Texte et image d'abord, 3D ensuite. Three.js n'est chargé sur aucune autre page.
- Animations, mémoire et contexte WebGL libérés en quittant la page. Exemple : `useRecit3D.ts`.
- **Berceau :** vide et sans rien dedans ni dessus. Une image ne doit pas contredire le couchage sûr.
- **Objectifs sur mobile :** LCP sous 2,5 s, CLS sous 0,1, moins de 450 Ko avant la 3D,
  3D de moins de 3 Mo code compris, animation fluide. `tests/e2e/weight.spec.ts` échoue au-delà des deux poids.

## Pages publiques simples

- `PublicPage.vue` : navbar, titre sur le mur rose, texte, pied de page. `LegalPage.vue` ajoute le sommaire et l'état de relecture.
- **Signes d'alerte :** les numéros d'abord, sans défiler. Ni image, ni animation, ni JavaScript nécessaire. 60 Ko au plus. L'imprimer
  donne deux feuilles, avec tous les pays. Le lien vers cette page est présent sur chaque écran.

## Contrôle avant de valider un écran

1. Captures à 320, 390, 768, 1024 et 1440 pixels, réellement regardées : `docs/captures-12b/index.html`, et `docs/captures-12c/index.html` pour les appels.
   `CAPTURES=dossier` devant un test de navigateur refait ses écrans dans les cinq largeurs
2. Contraste mesuré avec axe
3. Parcours complet au clavier, focus visible
4. Version calme et version sans JavaScript
5. Aucun défilement horizontal

## Réservation

- `BookingSlotPicker.vue` : les jours sont des fenêtres, les heures des boutons larges, rangés par moment de la journée. « 3 h » seul se lit parfois 15 h.
- Le fuseau est toujours écrit avec sa ville et l'heure qu'il y est. On ne parle jamais de l'heure de la doula à la mère.
- **Plusieurs doulas :** la mère choisit d'abord l'heure. « Avec Noor. » s'écrit avant la confirmation. « Choisir ma doula » n'apparaît qu'à partir de deux, et reste replié. Une autre doula est toujours proposée, jamais imposée : le bouton dit son prénom. Avec une seule doula, rien de tout cela ne s'affiche.
- Le bouton répète le jour et l'heure choisis. Une heure prise entre-temps ne vide aucun champ.
- Ouvrir un lien d'e-mail ne change rien : déplacer et annuler demandent d'être connectée, puis un second geste.
- « Encore une étape » : l'heure est gardée quinze minutes, et l'écran le dit. L'appel n'est confirmé qu'après le code ou le lien.

## Salle d'appel

Référence : écran « Appel vidéo » de `docs/maquette-espaces.html`. Composants : `app/components/call/`.

- Avant d'entrer, rien n'est demandé au navigateur sans un geste. Deux boutons de même taille, côte à côte : avec caméra (plein), sans caméra (contour).
- Fond prune, jamais noir. Six commandes au plus en bas, toutes nommées. « Quitter » est à part, en rouge foncé.
- À deux : l'autre en grand, soi en petit. En groupe : une grille, deux par ligne sur téléphone. La doula vient en premier.
- L'attente est un écran calme, sans compte à rebours. Une panne ou une coupure dit ce qui se passe et ce qui se fera tout seul.
- « Cet appel n'est pas enregistré » reste écrit pendant tout l'appel. S'il l'est, le voyant et « Arrêter » prennent sa place.
- Accepter et refuser un enregistrement ont la même taille et la même couleur.

## Espace connecté

Référence : `docs/maquette-espaces.html`. Elle l'emporte sur les règles plus anciennes. Ses noms, chiffres et titres sont fictifs.

- **Une seule coque** (`SpaceShell.vue`) : menu de 264 px à gauche sur ordinateur, icônes seules de 768 à 1079 px, cinq entrées en bas sur
  téléphone. `Échap` ferme « Plus ». Une entrée n'existe que quand sa page existe. Écrans et adresses : [inventaire-ecrans.md](inventaire-ecrans.md).
- **Système commun** (`app/assets/css/espaces.css` et `components/ui/`) : fond craie, lignes fines, arrondis de 12 à 24 px, aucune ombre sur le contenu.
  On sépare par l'espace et la taille du texte, pas par des cartes.
  - `UiTop` : titre, une phrase, une action. `UiRow` : une ligne avec son icône teintée et son bouton. `UiTabs`, `UiEmpty`, `UiSkeleton`, `UiToast`, `UiPages`, `UiSide`.
  - `UiSteps` : « Pour commencer ». Une case se coche par une vraie action, jamais à la main.
  - Tableau : `table.stack` devient une liste sur téléphone, chaque valeur garde le nom de sa colonne.
- Icônes des espaces : `espaces-icones.css`, chargé par `SpaceShell.vue`. La page d’accueil et la connexion ne les reçoivent pas.
- Un seul bouton plein par écran. Les autres sont en contour (`btn line`), ou des liens. Dans « À traiter », chaque ligne porte le sien.
- L'ordre d'un accueil : ce qu'il faut faire, puis les chiffres, puis « Pour commencer ». Un message en attente est une ligne d'« À traiter ».
- Une variable ne se montre jamais entre accolades : « [prénom de la doula] », avec la liste `slots` de `editeur.fr.json`.
- Une erreur se lit sous le champ qui manque, jamais seulement en haut du formulaire. Un écran vide propose la première action.
- Menu d'ordinateur : quand la hauteur suffit, seul le milieu glisse. « Mon compte » et la déconnexion restent en bas.
- **Accueil de la mère :** une bannière lilas avec sa prochaine étape et son chemin, puis trois lignes au plus, puis sa doula. La bannière change avec sa
  situation : compte gratuit, appel réservé, proposition, programme, accès terminé.
- **Accueil de la doula :** son prochain rendez-vous, sa journée heure par heure, ce qui attend un geste, ses mamans.
- **Accueil de l'administrateur :** le titre compte les choses à traiter. Quatre chiffres au plus, tous lus dans la base.
- Une couleur de fond (`teinte-…`) dit un genre de chose, jamais un état seul : le mot est toujours écrit.
- Filtres et onglets vivent dans l'adresse (`useFilter()`), sauf un nom ou un e-mail : la recherche n'y laisse rien.
- `components/account/` : une ligne montre ce qui est enregistré, un seul formulaire s'ouvre à la fois.
- Ce qui est écrit n'est jamais perdu : ni panne, ni session terminée, ni vérification d'identité ne vide un champ.
- Grossesse et bébé : mots neutres, aucune félicitation, aucune image de bébé. La situation a pu changer.
- Un conflit d'horaire est signalé, jamais réglé tout seul. Arrêter l'accès d'une doula montre tout ce qu'elle laisse avant le dernier bouton.
- Une doula se nomme par son prénom. On écrit « votre doula » à une mère, jamais « la doula » comme s'il n'y en avait qu'une.
- Aucune 3D, aucune animation d'arrivée. Un mouvement répond à un geste, en 200 ms, et disparaît avec `prefers-reduced-motion`.

## Vente

- **La proposition** se lit dans la fenêtre de la connexion, élargie : ce qui est compris d'un côté, l'argent de l'autre, sur fond pêche. Sur téléphone, le prix vient après les dates.
- Le prix total est le plus gros chiffre de la page. Les trois échéances sont écrites avec leur date et leur montant exact. Le bouton dit la somme débitée : « Payer 49,67 € ».
- Aucun compte à rebours, aucun « plus que 2 places », aucune case cochée d'avance. La date de fin s'écrit une fois, en petit.
- Qui accompagne est écrit avant le prix. Si ce n'est pas la doula de l'appel, une phrase dit pourquoi.
- Un refus ne parle jamais de faute : « Un paiement n'est pas passé. Ça arrive. » L'action suivante est toujours à côté.
- « Mode test : aucun argent réel » (`SaleTestBand`) reste visible partout où l'on paie, tant que l'argent n'est pas réel. Le paiement simulé n'a aucun champ de carte.
- Côté doula, un choix se touche sur toute sa case. Côté administrateur, l'état d'une vente est toujours écrit, jamais seulement coloré.

## Programme

- **L'accueil de la mère** répond à une seule question : « qu'est-ce que je fais maintenant ? » Une séance du jour prend la place de l'étape.
- On écrit « étape » à l'écran, « module » dans le code.
- Jamais de retard, de pourcentage, de série de jours, ni de « 3 sur 6 ». « Rien à faire aujourd'hui » est un état normal, écrit en grand.
- **Les six étapes** (`program/Steps.vue`) : une liste reliée par un fil, à gauche ; l'étape du moment en grand, à droite. Une étape fermée ne s'ouvre pas et dit
  sa date. Les images viennent de `design/blender/` (`program/Scene.vue`). Ni 3D, ni GSAP.
- **Une étape** : regarder, écouter ou lire, avec la durée de chacun. Le choix est retenu. Le texte intégral est toujours là.
- Commandes du lecteur sous l'image, à portée du pouce. Elles ne cachent ni les sous-titres, ni la référence, en bas et en haut de l'image.
- **Mode nuit :** suit le téléphone, ou l'interrupteur. Fond lilas très foncé, images assombries, texte crème. Jamais noir. Le serveur connaît le choix : aucun éclair blanc.
- Lecteur : l'élément du navigateur, avec nos commandes. Le [W3C conseille](https://www.w3.org/WAI/media/av/player/) un lecteur accessible existant ; nous gardons le nôtre pour la référence de la cliente,
  le titre neutre et la CSP. Il est donc testé au clavier et avec axe, à chaque étape. Pas encore avec un vrai lecteur d'écran.
- **Principes retenus ailleurs, sans rien copier :** une seule entrée « aujourd'hui » et des mots simples ([Headspace](https://developer.apple.com/news/?id=fkfnhq8u)) ; un seul prochain pas, et
  revenir en arrière est toujours permis ([Duolingo](https://blog.duolingo.com/new-duolingo-home-screen-design/)), sans ses séries de jours.

## Rendez-vous et messages

- **Un moment** (`agenda/Moment.vue`) : la date à gauche, le reste à côté, une ligne fine entre deux.
- Rendez-vous avec la doula et rendez-vous médicaux : deux onglets, deux couleurs, jamais mélangés.
- « Rejoindre la visio » n'existe que 15 minutes avant. D'ici là, une phrase le dit : pas de bouton grisé.
- Un seul formulaire ouvert à la fois, et une seule action principale : pendant un changement, « Réserver » disparaît.
- Une absence s'écrit « Manqué, pas compté ». Une séance manquée : « ça arrive », et l'étape reste ouverte.
- **Conversation :** deux couleurs, la doula à gauche, soi à droite. Pas de « vu », pas de « en train d'écrire ».
- Au-dessus du champ, toujours : « Ce n'est pas un service d'urgence », le lien vers les signes d'alerte, et le délai de réponse. Absente, la doula a une date de retour.
- La page se relit toutes les 20 secondes, seulement si elle est visible. Le champ n'est jamais vidé ni déplacé par un message qui arrive.
- **Listes de la doula :** aucun texte de message dans une liste : quelqu'un peut passer derrière l'écran.
- Une heure ne se coupe jamais en fin de ligne : espaces insécables dans `formatMinute()`.

## Pause

- **Aucun rose, aucun logo, aucune image, aucune animation.** Lilas et brume sur craie. Le logo montre une mère et ses enfants : il laisse la place au nom.
- Texte plus grand que dans le reste de l'espace. Une seule action, puis « Revenir ».
- Mots interdits sur ces écrans : bébé, grossesse, naissance, semaine, module. Un test les cherche.
- « Pause » veut dire une seule chose : le choix de la mère. Un accès arrêté par un paiement est « suspendu ».
- Ce qui parle d'une perte reste fermé, jusqu'à ce qu'elle l'ouvre. Jamais « pourquoi », jamais « reviens ».
- La page d'arrêt des messages suit les mêmes règles : elle s'ouvre peut-être après une perte.

## Message de la semaine et application

- Une idée, trois phrases, une action, un lien. Objet et aperçu toujours les mêmes.
- L'aide pour iPhone s'affiche une fois. Rien ne propose les notifications en dehors de « Mon compte ».

## Contenus et relecture

- **L'éditeur :** le plan à gauche, le contenu au centre, « Avant de publier » à droite. Sur téléphone, l'un sous l'autre. L'action principale est en haut, à côté de « Voir comme une mère ».
- Sous chaque nom de champ : où le texte apparaîtra, puis un exemple. L'exemple n'est jamais dans le champ : il disparaîtrait dès le premier mot.
- **États :** beurre pour un brouillon, brume en relecture, abricot pour une correction, sauge pour approuvé et en ligne. Le mot est toujours écrit : la couleur ne suffit pas.
- Un conseil d'écriture porte un trait rose clair, jamais le beurre ni le mot « erreur ».
- Une version comparée : barré et rose pour l'ancien, souligné et sauge pour le nouveau. Lisible sans la couleur.
- « Avant de publier » : une ligne par texte, avec son état écrit. Aucun pourcentage.
- Le nom du relecteur et la date s'affichent sous un contenu de santé après une vraie relecture. Sans son accord : « une personne soignante ».
- **Doulas :** aucune, son bureau vide ; une seule, un grand portrait et ses mots ; plusieurs, une fenêtre chacune sur le même palier. Sur téléphone, portrait à gauche et mots à droite.
- **Articles :** le plus récent en grand, les autres par deux. Le lien vers les signes d'alerte reste avant le texte. L'appel découverte tient en une phrase, à la fin.
- Jamais de photo d'une personne inventée, même dans une maquette : un aplat, ou le bureau.

## Mon carnet

- Un cahier, pas un dossier médical. Une question par écran, un titre qui est la question, aucune barre de progression.
- **Deux familles :** les plans ont un rebord rose ; les rendez-vous médicaux sont bleu brume, pour ne pas les prendre pour ceux de la doula.
- « Je ne sais pas encore » et « À demander à mon équipe » sont des réponses, à la même place à chaque question.
- L'état de l'enregistrement est toujours visible et toujours vrai : « Enregistré » s'affiche après la réponse du serveur, jamais avant.
- **La feuille :** texte à 11 points, prune sur blanc, titres soulignés de rose. Rien n'est coupé ni rapetissé. Une réponse longue passe d'une page à l'autre entre deux lignes.
- Sur l'accueil, une phrase au plus. Rien pendant la pause.
