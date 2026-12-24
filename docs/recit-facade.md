# « De la nuit au matin » : découpage

Découpage des sept scènes de la landing page. Les scènes 1 à 3 sont finies à l'étape 3B, les scènes 4
à 7 restent des brouillons. Code : `design/app/facade3d/`. Modèles : `design/blender/`.

## Le lieu

Une rue étroite, deux façades face à face. Sa chambre est au troisième étage. La nuit est lilas et
brumeuse, jamais noire. La seule source chaude est sa lampe. Unités en mètres.

## Règles de mise en scène

- **Une seule idée par scène,** et une seule chose qui bouge à la fois.
- La caméra avance toujours vers la lumière. Elle ralentit pendant qu'on lit, elle se déplace entre
  deux textes.
- Pas de mouvement brusque, pas de rotation rapide, pas de musique.
- On ne voit jamais le visage de la mère. Le bébé est toujours tenu, calme.
- Le texte occupe une zone calme de l'image : la brume, un mur, un rideau.

## Les scènes

Durée : hauteur de défilement, en écrans.

| | Caméra | Lumière | Ce qui vit | Texte | Vers la suite |
| --- | --- | --- | --- | --- | --- |
| **1. La façade dort** (2,4) | De loin et de biais : la façade se perd dans la brume, sous le texte. Très lente avancée. | Lilas et bleu brume. Une fenêtre abricot. | La brume, à peine | « Il est 3 h 12. Tout le monde dort. Sauf elle. » | La caméra continue, sans coupe |
| **2. Derrière le rideau** (2,6) | Face à la fenêtre, jusqu'à 2 m | La lampe éclaire le voilage par derrière. Le balcon reçoit un peu d'abricot. | Elle berce, une oscillation toutes les 4 secondes. Le voilage respire. | « On lui a tout expliqué sur l'accouchement. Presque rien sur l'après. » | Le voilage emplit l'image, puis s'écarte |
| **3. La chambre** (4,2) | Trois temps : la valise, la table de nuit, le berceau | Lampe hors champ, coins lilas | La poussière dans la lumière. L'écran du téléphone s'allume et s'éteint. Son ombre à elle, sur le mur, berce toujours. Le berceau est vide, sans rien dedans ni dessus. | « Tout le monde demande des nouvelles du bébé. Et elle ? » | La caméra se retourne vers la fenêtre |
| **4. Quelqu'un répond** (2) | Depuis la chambre, vers la façade d'en face | Une deuxième fenêtre s'allume, beurre | La lumière monte en deux secondes | « Et puis, quelqu'un répond. » | On passe la fenêtre |
| **5. Les autres** (2) | On recule et on s'élève dans la rue | Les fenêtres s'allument une à une | Une silhouette ou deux, au loin | « D'autres femmes sont éveillées, elles aussi. » | Le ciel pâlit |
| **6. L'aube** (3) | Face à la façade, montée lente | L'aube descend du toit vers la rue | Six fenêtres s'ouvrent, une par module | Les six modules du programme | La caméra choisit une fenêtre |
| **7. Le matin** (2) | On entre dans la lumière | Craie, abricot, beurre | Les rideaux se soulèvent | « Cette fenêtre sera peut-être la tienne. Ne la traverse pas seule. » et le bouton | Fin |

## Écran vertical

Même récit, cadrages différents : la façade est plus proche, la fenêtre se place au tiers bas, le texte
au-dessus. Dans la chambre, la caméra recule et baisse les yeux, pour garder l'objet sous le texte.

## Texte et accessibilité

Chaque scène est une vraie section de la page, posée devant l'image fixe. Le texte reste en place
pendant sa scène avec `position: sticky`. Deux textes ne peuvent donc pas se superposer, et la recherche
du navigateur mène à la bonne scène.
