# Design

Règles permanentes des interfaces. Elles complètent le cahier des charges et s'appliquent à toutes les
étapes. La direction visuelle est à choisir parmi les trois maquettes de `/dev/design`. Une fois
choisie, ses couleurs et ses polices seront ajoutées ici.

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

## Landing page, à construire à l'étape 4

GSAP et ScrollTrigger, avec un récit continu : **« De la nuit au matin »**.

1. 3 h du matin, une seule fenêtre allumée
2. On a préparé la naissance, mais personne n'a parlé de l'après
3. Le retour à la maison
4. Une deuxième lumière : la doula
5. D'autres fenêtres : le groupe et les proches
6. Le jour se lève sur les six semaines du programme
7. Le matin : réserver un appel découverte

- La lumière et les couleurs évoluent avec le défilement, de la nuit vers les pastels.
- Émotion juste, sans dramatiser ni faire peur.
- Le défilement reste naturel. La scène tient en place avec `position: sticky`, sans l'option `pin`.
- Le bouton de réservation est toujours accessible. Il ne cache jamais le texte d'une scène fixe.
- Contenu lisible sans JavaScript. Version calme si `prefers-reduced-motion` est actif. Les deux
  passent par la même règle CSS : `(scripting: enabled) and (prefers-reduced-motion: no-preference)`.
- Version mobile pensée à part et plus légère.
- Animer seulement `transform`, `opacity` et le tracé d'un trait SVG.
- Animations nettoyées au changement de page avec `revert()`. Exemple : `useScrollStory.ts`.
- **Objectifs sur mobile :** LCP sous 2,5 s, CLS sous 0,1, animation fluide, page de moins de 500 Ko.

## Contrôle avant de valider un écran

1. Captures à 390, 768 et 1440 pixels, réellement regardées
2. Contraste mesuré avec axe
3. Parcours complet au clavier, focus visible
4. Version calme et version sans JavaScript
5. Aucun défilement horizontal

## Les trois directions

Maquettes du dossier `design/`, chargées seulement par `pnpm dev`. Contrastes calculés avec la formule
WCAG.

| | La façade | Le creux du bras | Le fil |
| --- | --- | --- | --- |
| Idée | Une fenêtre allumée dans un immeuble endormi | Une même forme qui porte, en trois tailles | Un seul trait relie chaque moment |
| Pastels | Céladon, beurre | Abricot, lilas poudré, mousse | Brume, maïs |
| Encre | Vert nuit | Aubergine | Pétrole, trait safran |
| Polices | Familjen Grotesk | Young Serif et Figtree | Ysabeau |
| Illustration | Architecture à plat | Papiers découpés | Dessin au trait |
| Composition | Fenêtres, cadres, angles droits | Grandes courbes emboîtées | Texte posé le long d'un fil, sans cadre |
| Texte sur fond | 12,1 | 12,5 | 10,8 |
| Texte du bouton | 8,7 | 9,5 | 12,4 |
| Contraste le plus faible | 7,9 (bord de champ) | 7,9 (bord de champ) | 4,6 (bord de champ), 5,4 (texte safran) |

## Licences

| Élément | Licence |
| --- | --- |
| Familjen Grotesk, Young Serif, Figtree, Ysabeau | SIL Open Font License 1.1, usage commercial permis |
| Phosphor Icons | MIT |
| GSAP et ScrollTrigger | [Licence standard gratuite](https://gsap.com/standard-license), usage commercial permis. Interdit : créer un outil visuel d'animation concurrent de Webflow |
| Illustrations | Dessinées pour ce projet |
