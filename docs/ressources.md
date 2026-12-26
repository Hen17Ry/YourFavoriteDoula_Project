# Ressources visuelles et licences

Tout est servi par notre site. Aucun fichier n'est chargé depuis un autre domaine.

## Modèles et textures

Licences vérifiées le 24 décembre 2026.

| Ressource | Auteur | Source | Licence | Usage |
| --- | --- | --- | --- | --- |
| Body Female - Realistic, lot « Human Base Meshes » 1.4.1 | Dan Ulrich, Blender Studio | [blender.org](https://www.blender.org/download/demo-files/) | CC0, inscrite dans le fichier | Corps de Léa, des autres mères et de la doula, vues de dos, de loin ou à travers un voilage. Son visage n'est jamais lisible |
| Painted Wooden Nightstand | Kirill Sannikov, Poly Haven | [polyhaven.com](https://polyhaven.com/a/painted_wooden_nightstand) | [CC0](https://polyhaven.com/license) | Table de nuit, repeinte |
| Throw Pillows 01 | Serhii Khromov, Poly Haven | [polyhaven.com](https://polyhaven.com/a/throw_pillows_01) | CC0 | Coussins, repeints |
| Herringbone Parquet | Jenelle van Heerden et Sergej Majboroda, Poly Haven | [polyhaven.com](https://polyhaven.com/a/herringbone_parquet) | CC0 | Parquet |
| Rough Linen | colormass et Rico Cilliers, Poly Haven | [polyhaven.com](https://polyhaven.com/a/rough_linen) | CC0 | Draps, tapis, linge, fauteuils |
| Façades, rue, boulangerie, vélo, chat, plantes, chambre, six pièces du programme, cour, escalier, bureau, boîtes aux lettres, tissus, bébé emmailloté, cheveux, vêtements | Créés pour ce projet | `design/blender/` | Au projet | Tout le reste |
| Vidéo, audio, sous-titres et fiche de test (`media-local/`), image d'écran verrouillé (`public/logo/lecture.png`) | Créés pour ce projet | `design/outils/medias-test.sh`, `design/outils/fiche-test.mjs` | Au projet | Essais du programme. Ni bébé, ni visage, ni voix. Jamais sur un vrai site |

Le logo vient de la cliente (`design/references/logo/`). Léa et les autres personnages sont inventés.

Aucune photo. Aucune image créée par un générateur d'images : celles des sections sont calculées dans
Blender à partir de ces modèles.

## Bibliothèques

| Bibliothèque | Version | Licence |
| --- | --- | --- |
| Three.js | 0.188.0 | MIT |
| Lenis | 1.3.32 | MIT |
| GSAP et ScrollTrigger | 3.15.1 | [Licence standard gratuite](https://gsap.com/standard-license), usage commercial permis. Interdit : créer un outil d'animation visuel concurrent de Webflow |
| Phosphor Icons | 2.1.1 | MIT |
| Familjen Grotesk | 5.3.1 | SIL Open Font License 1.1 |

## Refaire les fichiers 3D

Il faut Blender 5.3 et Python 3 avec NumPy et Pillow. `<travail>` est un dossier temporaire, hors de Git.
Compter environ une heure sur un Ryzen 5 3500U. Les images fixes demandent `chambre.blend`, écrit par
`lieu.py`.

```sh
python3 design/blender/sources.py <travail>/sources
design/blender/silhouettes.sh blender <travail>/sources <travail>
SAMPLES=40 blender -b -P design/blender/lieu.py -- <travail>/sources <travail> facade rue chambre
blender -b -P design/blender/images.py -- <travail>/sources <travail> prepare body feed sleep emotions \
  partner matin escalier bureau cour boites linge tasses valise nuit gens berceuse doula
python3 design/blender/assemble.py <travail> public/facade
# avec pnpm dev lancé à côté :
node design/outils/images-fixes.mjs
```

La lumière est calculée une fois par Blender et enregistrée dans les textures. Le navigateur n'a donc
pas d'ombres à calculer. La géométrie est dans `lieu.bin`, un format simple sur 16 bits,
compressé avec gzip et ouvert par le navigateur lui-même (`DecompressionStream`) : les formats
compressés courants (Draco, Meshopt, KTX2) demandent WebAssembly, que notre CSP interdit.

## Refaire les logos

```sh
python3 design/outils/logo.py design/references/logo public/logo   # demande NumPy et Shapely
node design/outils/icones.mjs
```
