# « De la nuit au matin » : découpage de la page

Landing page de La façade, à l'adresse `/`. Code du récit : `app/facade3d/`. Sections :
`app/components/facade/`. Modèles et images : `design/blender/`.

## L'idée

Chaque section est un endroit de l'immeuble. On passe de fenêtre en fenêtre, de la nuit au matin, puis on
arrive dans la rue. **Plus on avance, plus la page devient claire et pratique.**

## Le lieu

Une rue étroite, deux immeubles face à face. Elle habite au dernier étage, sous les toits, à l'angle de
la rue : le texte se pose dans le ciel, pas sur les fenêtres. La doula habite en face, un étage plus bas.
Sa fenêtre reste éteinte la nuit et s'allume le matin. Au rez-de-chaussée,
une boulangerie s'allume à l'aube. La nuit est lilas, jamais noire. Unités en mètres.

## Règles de mise en scène

- **Une seule idée par écran,** et une ou deux choses qui bougent, pas plus.
- La caméra avance vers la lumière. Elle ralentit pendant qu'on lit.
- **Aucun écran sans sujet visible, information utile et détail vivant.**
- Deux sections de suite n'ont jamais la même mise en page.
- Chaque section commence par un élément venu de la précédente.
- Jamais de gros plan de visage. Le bébé est toujours tenu, calme : il bouge à peine.
- **Des gestes vrais :** Léa berce, remet une mèche, prend son téléphone, relâche les épaules en lisant.
- **La nuit, ce sont les autres mères qui sont réveillées, pas la doula.** Elles sont différentes : âge,
  corps, cheveux, peau, une avec son partenaire, une enceinte.
- Chaque texte reste assez longtemps pour être lu deux fois : 0,125 écran par mot, 1,2 écran au moins.
- Le berceau est vide, sans rien dedans ni dessus. Aucune ombre floue près de lui.
- Aucun rectangle derrière les mots. Ils se posent dans le ciel, sur le mur de la chambre, ou là où
  l'immeuble se perd dans la brume (`BRUMES`, dans `decoupage.ts`). Seuls les messages ont une bulle.
- Elle est assise de dos dans la chambre, bébé contre l'épaule. La caméra reste derrière elle.

## Les sections

Durée : hauteur de défilement, en écrans. « 3D » : la scène est dessinée en direct. Les autres sections
utilisent des images préparées dans Blender.

| Section et lieu | But | Contenu | Composition | Transition vers la suite |
| --- | --- | --- | --- | --- |
| **0. Navbar** | S'orienter et réserver à tout moment | Quatre liens, connexion, réservation | Dans le ciel, puis de la pierre de l'immeuble, teintée par la scène. Sur mobile, un menu à deux volets | Suit toute la page |
| **1. Ouverture**, les toits, 3D (1,9) | Rencontrer Léa et comprendre l'offre | « 3 h 12. Léa ne dort pas. », puis l'offre, bien séparée | Grand titre dans le ciel, immeuble entier à côté | La caméra continue vers sa fenêtre |
| **2a. Derrière le rideau**, 3D (3) | Dire le manque | « On l'a bien préparée à l'accouchement. », « Mais personne ne lui a parlé de l'après. » | Elle berce, remet une mèche ; texte dans la brume | Le voilage s'écarte |
| **2b. La chambre**, 3D (3,1) | Montrer l'oubli | Le téléphone s'allume : « Comment va le bébé ? » Puis, jamais envoyé : « Et toi, ça va ? » | Sa table, puis elle, de dos, près du berceau vide | On s'approche de son épaule |
| **2c. Le message**, 3D (3,4) | Montrer le premier pas | « Je suis fatiguée, et je n'ose pas demander de l'aide. », envoyé à 3 h 20 | Par-dessus son épaule, téléphone en main | Elle éteint, la caméra passe la fenêtre |
| **2d. Les autres**, 3D (3,2) | Présenter le groupe | « À la même heure, d'autres mères sont réveillées », huit à douze par groupe | Neuf fenêtres s'allument, avec quelqu'un derrière chacune | On entre dans un rideau éclairé, qui remplit l'écran |
| **3. Tu te reconnais ?**, derrière le rideau | Relier l'émotion à la solution | Quatre difficultés, quatre réponses | Quatre lignes : une phrase dite, un objet en gros plan, la réponse | Le store se lève sur l'aube |
| **4a. L'aube**, 3D (6) | La réponse, puis le programme | 8 h 40, sa doula lui a répondu ; « Semaine après semaine, Léa n'est plus seule. » | Sa chambre au matin, la doula à sa table, puis six fenêtres s'ouvrent | La caméra s'arrête sur un étage |
| **4b. Le programme**, le long du balcon | Connaître les six modules | Thème, ce qu'on apprend, ce qu'on emporte | **Défilement horizontal**, le seul de la page. Sur mobile, une fenêtre après l'autre | La rambarde devient celle de l'escalier |
| **5. Comment ça se passe**, l'escalier | Rassurer sur la suite | L'appel, l'inscription, les six semaines | Image fixe d'un côté, trois paliers qui descendent | Une porte entrouverte laisse passer la lumière |
| **6. La doula**, chez elle | Savoir à qui on parle | Portrait, parcours, façon de travailler, ce qu'elle fait et ne fait pas | Grand portrait et texte, puis deux listes inégales | Sa table se prolonge |
| **7. L'application**, sur la table | Voir l'outil | Trois vrais écrans : programme, plan, questions | Trois téléphones décalés | Le dernier téléphone dépasse sur la cour |
| **8. Le groupe**, la cour | Donner envie de venir | 8 à 12 femmes, déroulement, règles de parole | Image plein écran, puis le déroulement en ligne | Un fil à linge part de la cour |
| **9. Les offres**, le fil à linge | Choisir | 149 € et 490 €, trois fois, aide pour choisir | Deux draps suspendus, de tailles différentes | On arrive sur le carrelage du hall |
| **10. Avis** | Rien pour l'instant | Absente tant qu'aucun avis réel n'existe | | |
| **11. Questions**, les boîtes aux lettres | Lever les objections | Huit questions | Image et titre fixes, liste qui s'ouvre | La porte s'ouvre sur le matin |
| **12. Le matin**, 3D (2,4) | Réserver | « Toi aussi, tu as le droit d'être accompagnée. » | Fenêtre ouverte en grand, texte à côté | La caméra descend dans la rue |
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

## Bilan de l'étape 3D (25 décembre 2026)

Notes données par Claude en regardant les captures et les vidéos : un avis interne, pas un test avec de
vraies utilisatrices. Le test qui compte reste à faire : cinq femmes concernées, qui racontent l'histoire
après l'avoir vue une fois.

- **Textes seuls, images cachées :** l'histoire se suit. Léa veille, elle n'a pas été préparée à l'après,
  personne ne lui demande comment elle va, elle écrit, elle n'est pas la seule, sa doula répond le matin.
- **Images seules, textes cachés :** l'émotion reste. Le passage du message perd en précision : on voit
  qu'elle écrit, pas à qui.
- **Reste sous 8 sur 10 :** la section de la doula, sans vrai portrait ni parcours. Les personnages vus de
  près gardent des formes simples ; on évite donc les plans serrés.

Contraste des textes du récit, mesuré sur l'image tous les 0,15 écran, en 390, 768 et 1440 px, avec
`design/outils/contraste.mjs` : aucun texte sous le seuil AA. Le script est à relancer après chaque
changement de cadrage, de lumière ou de brume.

Navbar tout en haut, sans fond, mesurée au pixel le plus sombre derrière chaque lien, de 390 à 1920 px :
4,9 au minimum, devant la cheminée.

Mesures de l'étape 3D, sur une copie de production, sans compression, trois passages :

| | Mobile, 4G lente, processeur ralenti 4 fois | Ordinateur, sans limite |
| --- | --- | --- |
| LCP | 1,0 s | 0,5 s |
| CLS | 0 | 0 |
| Avant affichage complet | 498 Ko | 483 à 519 Ko |
| Décor 3D ; avec le code 3D | 1 486 Ko ; 2 176 Ko | 2 440 Ko ; 3 130 Ko |
| 3D prête après | 16,5 s, image fixe en attendant | 1,7 s |

Poids à l'étape 4, sur la version de production, mesurés par `tests/e2e/weight.spec.ts` : **337 Ko** sur mobile avant la 3D (limite 450) ;
**2 670 Ko** de 3D sur ordinateur, code compris (limite 3 000). Les images et les modèles n'ont pas changé : le gain vient des scripts
compressés au build, et de la 3D qui n'est plus préchargée par les appareils qui ne l'affichent pas.

Fluidité : 30 images par seconde régulières, sur un ordinateur en économie d'énergie qui limite le
navigateur à 30. Sans cette limite, une image se calcule en 1,5 à 2,2 ms. Aucun vrai téléphone testé.
