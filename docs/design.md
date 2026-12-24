# Design

Règles permanentes des interfaces. Elles complètent le cahier des charges et s'appliquent à toutes les
étapes. Direction choisie : **La façade**, visible sous `/dev/design/facade`.

## Identité

- **Le pastel est la couleur principale,** avec ses dérivés. Il sert aux fonds, aux surfaces et aux
  illustrations. Textes et actions utilisent des tons foncés de la même famille.
- **Ton chaleureux, calme et adulte.** Ni rose bébé, ni bleu bébé. On tutoie, avec des phrases courtes.
- **Contraste mesuré, jamais supposé** (WCAG 2.2 AA) : 4,5 pour le texte ; 3 pour le grand texte, les
  bords de champ, les icônes utiles et le contour de focus.
- Le sens ne passe jamais par la couleur seule : toujours un mot ou une forme en plus.
- **Deux polices au maximum,** avec du caractère, une licence qui autorise l'usage commercial, et
  servies par notre site.
- **Une seule famille d'icônes :** Phosphor, style « regular », licence MIT. Jamais d'emoji comme icône.
- Aucune image protégée. Aucune photo présentée comme une vraie cliente.

## Couleurs

Variables dans `design/app/assets/facade.css`. Le pastel domine partout, y compris la nuit. **Jamais de
noir.** Contraste du texte prune sur chaque fond, calculé avec la formule WCAG :

| Nom | Valeur | Rôle | Texte prune |
| --- | --- | --- | --- |
| Lilas | `#D9CFF0` | Nuit, navigation | 8,5 |
| Bleu brume | `#CFE0F2` | Nuit, volets, cadres | 9,3 |
| Abricot | `#FBD3B9` | Lumière de la lampe | 9,1 |
| Beurre | `#FBEBBE` | Lumière, élément actif | 10,6 |
| Sauge | `#D3E5D3` | Accent naturel | 9,5 |
| Craie | `#FFFBF6` | Fond clair, texte des boutons | 12,2 |
| Prune | `#3A2E4A` | Textes, boutons, bords de champ | |
| Prune clair | `#54436B` | Bouton survolé, texte craie à 8,5 | |
| Lilas profond | `#A99CD0` | Traits décoratifs, jamais de texte | 5,0 |

- La lumière va toujours de l'abricot vers le beurre, comme une lampe derrière un rideau. Elle signale ce
  qui est actif ou nouveau.
- **Formes :** fenêtres, volets, montants épais, angles droits.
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

- Un bouton dit ce qui va se passer : « Recevoir mon lien », pas « Valider ».
- Une action garde le même nom du début à la fin.
- Une erreur dit ce qui s'est passé et quoi faire. Elle n'accuse jamais la mère.
- Un écran vide propose la première chose à faire.
- Pas de conseil médical. Un texte de santé non relu porte « À VALIDER ».

## Application et tableaux de bord

- **Une action principale par écran.** La mère voit d'abord ce qui compte aujourd'hui, pas des
  statistiques.
- Navigation de quatre entrées au plus, en bas de l'écran sur mobile, utilisable d'une main.
- Le lien « Signes d'alerte » est présent sur chaque écran.
- Zones tactiles de 44 pixels au minimum. Texte de 16 pixels au minimum, sauf étiquettes de navigation.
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

## Landing page

Prototype sous `/dev/design/facade`, à finir puis à rendre public à l'étape 4. Récit continu en 3D :
**« De la nuit au matin »**. Découpage dans [recit-facade.md](recit-facade.md), licences dans
[ressources.md](ressources.md).

1. 3 h du matin, une seule fenêtre allumée
2. On a préparé la naissance, mais personne n'a parlé de l'après
3. Le retour à la maison
4. Une deuxième lumière : la doula
5. D'autres fenêtres : le groupe et les proches
6. Le jour se lève sur les six semaines du programme
7. Le matin : réserver un appel découverte

Autour du récit, la page est complète : difficultés et réponses, programme, étapes, doula, application,
groupe, offres, questions, rue et liens. Chaque section est un endroit de l'immeuble.

- Une section commence par quelque chose qui vient de la précédente. Jamais deux sections de suite avec
  la même composition. Un seul défilement horizontal dans la page, et seulement sur grand écran.
- Plus on avance, plus la page devient claire et pratique.
- Un seul canvas. Les sections de lecture utilisent des images calculées dans Blender (`FacadeImage`).
- Pas de voile derrière les textes du récit : ils se posent dans le ciel ou sur un mur calme.
- Le matin garde des pastels nets : abricot, sauge, bleu brume, beurre et lilas. Jamais beige.
- La section des avis n'affiche rien tant qu'il n'existe pas d'avis réels.
- Un contenu que nous n'avons pas porte « À COMPLÉTER » ou « À VALIDER » à l'écran.
- La lumière et les couleurs évoluent avec le défilement, de la nuit vers les pastels.
- Émotion juste, sans dramatiser ni faire peur.
- Le défilement reste naturel. La scène tient en place avec `position: sticky`, sans l'option `pin`.
- Le bouton de réservation est toujours accessible. Il ne cache jamais le texte d'une scène fixe.
- Contenu lisible sans JavaScript. Version calme si `prefers-reduced-motion` est actif. Les deux
  passent par la même règle CSS : `(scripting: enabled) and (prefers-reduced-motion: no-preference)`.
- Version mobile pensée à part et plus légère.
- En HTML, animer seulement `transform` et `opacity`. Le reste se passe dans la scène 3D.
- **Trois niveaux :** complet, léger, images fixes. La qualité baisse seule si l'animation ralentit.
  Choix dans `design/app/facade3d/qualite.ts`. `?qualite=legere` force un niveau.
- Texte et image d'abord, 3D ensuite. Three.js n'est chargé sur aucune autre page.
- Animations, mémoire et contexte WebGL libérés en quittant la page. Exemple : `useRecit3D.ts`.
- **Berceau :** vide et sans rien dedans ni dessus. Une image ne doit pas contredire le couchage sûr.
- **Objectifs sur mobile :** LCP sous 2,5 s, CLS sous 0,1, premier affichage de moins de 500 Ko,
  ressources 3D de moins de 3 Mo, animation fluide.

## Contrôle avant de valider un écran

1. Captures à 390, 768 et 1440 pixels, réellement regardées
2. Contraste mesuré avec axe
3. Parcours complet au clavier, focus visible
4. Version calme et version sans JavaScript
5. Aucun défilement horizontal
