# « De la nuit au matin » : découpage de la page

Landing page de La façade, sous `/dev/design/facade`. Code du récit : `design/app/facade3d/`. Sections :
`design/app/components/facade/`. Modèles et images : `design/blender/`.

## L'idée

Chaque section est un endroit de l'immeuble. On passe de fenêtre en fenêtre, de la nuit au matin, puis on
arrive dans la rue. **Plus on avance, plus la page devient claire et pratique.**

## Le lieu

Une rue étroite, deux immeubles face à face. Elle habite au dernier étage, sous les toits, à l'angle de
la rue : le texte se pose dans le ciel, pas sur les fenêtres. La doula habite en face. Au rez-de-chaussée,
une boulangerie s'allume à l'aube. La nuit est lilas, jamais noire. Unités en mètres.

## Règles de mise en scène

- **Une seule idée par écran,** et une ou deux choses qui bougent, pas plus.
- La caméra avance vers la lumière. Elle ralentit pendant qu'on lit.
- **Aucun écran sans sujet visible, information utile et détail vivant.**
- Deux sections de suite n'ont jamais la même mise en page.
- Chaque section commence par un élément venu de la précédente.
- On ne voit jamais le visage de la mère. Le bébé est toujours tenu, calme.
- Le berceau est vide, sans rien dedans ni dessus. Aucune ombre floue près de lui.
- Pas de voile sur l'image. L'ouverture s'écrit dans le ciel, « Et elle ? » à même le mur. Les autres
  textes sont sur un petit papier clair, qui change de place avec le regard.
- Elle est assise de dos dans la chambre, bébé contre l'épaule. La caméra reste derrière elle.

## Les sections

Durée : hauteur de défilement, en écrans. « 3D » : la scène est dessinée en direct. Les autres sections
utilisent des images préparées dans Blender.

| Section et lieu | But | Contenu | Composition | Transition vers la suite |
| --- | --- | --- | --- | --- |
| **0. En-tête** | S'orienter et réserver à tout moment | Quatre liens, connexion, réservation | Barre fine. Sur mobile, un menu plein écran | Suit toute la page |
| **1. Ouverture**, les toits, 3D (1,6) | Comprendre l'offre en 10 secondes | « Il est 3 h 12. Tout le monde dort. Sauf elle. », ce qu'on propose, réserver, passer le récit | Grand titre dans le ciel, immeuble entier à côté | La caméra continue vers sa fenêtre |
| **2a. Derrière le rideau**, 3D (2) | Dire le manque | « On lui a tout expliqué sur l'accouchement. Presque rien sur l'après. » | Plein écran, texte court à côté de la fenêtre | Le voilage s'écarte |
| **2b. La chambre**, 3D (3,3) | Montrer le retour | La valise, les messages, puis « Et elle ? » | Trois gros plans, texte à trois places différentes | La caméra suit la lumière jusqu'à la fenêtre |
| **2c. La lampe d'en face**, 3D (1,6) | Présenter la doula | Elle écrit à sa doula, délai de réponse | Une fenêtre allumée dans le cadre de la sienne | On passe la fenêtre |
| **2d. Les autres**, 3D (2) | Présenter le groupe | « D'autres mères », 8 à 12 par groupe | Façade entière, texte dans la rue | On entre dans un rideau éclairé, qui remplit l'écran |
| **3. Ce qui pèse, ce qui aide**, derrière le rideau | Relier l'émotion à la solution | Quatre difficultés, quatre réponses | Quatre lignes : une phrase dite, un objet en gros plan, la réponse | Le store se lève sur l'aube |
| **4a. L'aube**, 3D (2,2) | Annoncer le programme | « Six semaines. Une fenêtre s'ouvre à chaque fois. » | Façade plein écran, six fenêtres s'ouvrent | La caméra s'arrête sur un étage |
| **4b. Le programme**, le long du balcon | Connaître les six modules | Thème, ce qu'on apprend, ce qu'on emporte | **Défilement horizontal**, le seul de la page. Sur mobile, une fenêtre après l'autre | La rambarde devient celle de l'escalier |
| **5. Comment ça se passe**, l'escalier | Rassurer sur la suite | L'appel, l'inscription, les six semaines | Image fixe d'un côté, trois paliers qui descendent | Une porte entrouverte laisse passer la lumière |
| **6. La doula**, chez elle | Savoir à qui on parle | Portrait, parcours, façon de travailler, ce qu'elle fait et ne fait pas | Grand portrait et texte, puis deux listes inégales | Sa table se prolonge |
| **7. L'application**, sur la table | Voir l'outil | Trois vrais écrans : programme, plan, questions | Trois téléphones décalés | Le dernier téléphone dépasse sur la cour |
| **8. Le groupe**, la cour | Donner envie de venir | 8 à 12 femmes, déroulement, règles de parole | Image plein écran, puis le déroulement en ligne | Un fil à linge part de la cour |
| **9. Les offres**, le fil à linge | Choisir | 149 € et 490 €, trois fois, aide pour choisir | Deux draps suspendus, de tailles différentes | On arrive sur le carrelage du hall |
| **10. Avis** | Rien pour l'instant | Absente tant qu'aucun avis réel n'existe | | |
| **11. Questions**, les boîtes aux lettres | Lever les objections | Huit questions | Image et titre fixes, liste qui s'ouvre | La porte s'ouvre sur le matin |
| **12. Le matin**, 3D (2,4) | Réserver | « Cette fenêtre sera peut-être la tienne. » puis la promesse du cahier des charges | Fenêtre ouverte en grand, texte à côté | La caméra descend dans la rue |
| **13. Pied de page**, la rue | Trouver le reste | Liens, mentions, contact, signes d'alerte | Trottoir clair, au pied de la boulangerie | Fin |

## Écran vertical

Des cadrages et des mises en page propres, pas une version réduite :

- le texte occupe le haut, dans le ciel ou sur un mur ; le sujet occupe le bas ;
- le programme défile vers le bas, une fenêtre par étage ;
- les écrans de l'application alternent à gauche et à droite.

## Technique

- **Un seul canvas** pour toute la page. Il reste en place derrière les sections de lecture, qui sont
  opaques. Quand elles couvrent l'écran, le dessin s'arrête et la caméra change de lieu.
- Chaque scène est une vraie section. Ses textes se relaient dans un cadre `position: sticky`.
- Sans JavaScript ou en mouvement réduit : une image et ses textes par scène, tout le reste est identique.

## Références étudiées

Une idée retenue par site, vue le 24 décembre 2026. Aucun texte, image ou écran repris.

| Site | Ce qui a été vu | Principe retenu |
| --- | --- | --- |
| may.app | Page d'accueil entière | Montrer l'application avec de vrais écrans, un usage par écran |
| oulahealth.com | Page d'accueil entière | Dire l'offre et proposer le rendez-vous dès le premier écran |
| mavenclinic.com | Page d'accueil entière | Garder la réservation visible dans l'en-tête, du début à la fin |
| Renée Crown Wellness Institute | Site de l'institut, début et fin | Accrocher par une question humaine, puis dire « je ne suis pas seule » |
| Bright Biotech | Six écrans du récit | Un seul objet suivi de près, très peu de mots par écran |
| The Spark | Écran d'accueil seulement : l'œuvre demande WebGPU | Une seule lumière suffit à raconter une présence |

## Bilan de l'étape 3C (24 décembre 2026)

Notes données par Claude en regardant les captures et les vidéos : un avis interne, pas un test avec de
vraies utilisatrices. Dans l'ordre : richesse, clarté, émotion, enchaînement, originalité.

| Section | Rich. | Clarté | Émot. | Ench. | Orig. |
| --- | --- | --- | --- | --- | --- |
| 1. Ouverture | 9 | 9 | 9 | 9 | 9 |
| 2. Récit | 8 | 8 | 9 | 9 | 9 |
| 3. Ce qui pèse, ce qui aide | 8 | 9 | 8 | 9 | 8 |
| 4. Programme | 9 | 9 | 8 | 9 | 9 |
| 5. Comment ça se passe | 8 | 9 | 8 | 8 | 8 |
| 6. La doula, sans portrait ni parcours | 8 | 7 | 6 | 8 | 8 |
| 7. Dans l'application | 8 | 9 | 8 | 8 | 8 |
| 8. Le groupe | 9 | 9 | 8 | 9 | 9 |
| 9. Offres | 8 | 9 | 8 | 8 | 9 |
| 11. Questions | 8 | 9 | 8 | 8 | 8 |
| 12. Le matin | 9 | 9 | 9 | 9 | 8 |
| 13. Rue et pied de page | 8 | 9 | 8 | 9 | 8 |

La section 6 reste sous 8 : seuls un vrai portrait et un vrai parcours peuvent la faire monter.

Mesures sur une copie de production, sans compression, trois passages :

| | Mobile, 4G lente, processeur ralenti 4 fois | Ordinateur, sans limite |
| --- | --- | --- |
| LCP | 0,9 à 1,0 s | 0,4 s |
| CLS | 0,001 | 0,003 |
| Avant affichage complet | 485 Ko | 515 Ko |
| Décor 3D ; avec le code 3D | 2 292 Ko ; 2 977 Ko | 3 085 Ko ; 3 770 Ko |
| 3D prête après | 20 s, image fixe en attendant | 1,4 s |
