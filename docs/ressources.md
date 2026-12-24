# Ressources visuelles et licences

Tout est servi par notre site. Aucun fichier n'est chargé depuis un autre domaine.

## Modèles et textures

Licences vérifiées le 24 décembre 2026.

| Ressource | Auteur | Source | Licence | Usage |
| --- | --- | --- | --- | --- |
| Body Female - Realistic, lot « Human Base Meshes » 1.4.1 | Dan Ulrich, Blender Studio | [blender.org](https://www.blender.org/download/demo-files/) | CC0, inscrite dans le fichier | Corps de la mère, vue de dos ou à travers le voilage. Son visage n'est jamais lisible |
| Painted Wooden Nightstand | Kirill Sannikov, Poly Haven | [polyhaven.com](https://polyhaven.com/a/painted_wooden_nightstand) | [CC0](https://polyhaven.com/license) | Table de nuit, repeinte |
| Throw Pillows 01 | Serhii Khromov, Poly Haven | [polyhaven.com](https://polyhaven.com/a/throw_pillows_01) | CC0 | Coussins, repeints |
| Herringbone Parquet | Jenelle van Heerden et Sergej Majboroda, Poly Haven | [polyhaven.com](https://polyhaven.com/a/herringbone_parquet) | CC0 | Parquet |
| Rough Linen | colormass et Rico Cilliers, Poly Haven | [polyhaven.com](https://polyhaven.com/a/rough_linen) | CC0 | Draps, tapis, linge, fauteuils |
| Façades, rue, boulangerie, vélo, chat, plantes, chambre, six pièces du programme, cour, escalier, bureau, boîtes aux lettres, tissus, bébé emmailloté | Créés pour ce projet | `design/blender/` | Au projet | Tout le reste |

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
blender -b -P design/blender/mere.py -- <travail>/sources <travail>/mere-bras.blend bras
blender -b -P design/blender/mere.py -- <travail>/sources <travail>/mere-epaule.blend epaule
SAMPLES=40 blender -b -P design/blender/lieu.py -- <travail>/sources <travail>
blender -b -P design/blender/images.py -- <travail>/sources <travail> prepare body feed sleep emotions \
  partner matin escalier bureau cour boites linge tasses valise nuit
python3 design/blender/assemble.py <travail> design/public/facade
# avec pnpm dev lancé à côté :
node design/outils/images-fixes.mjs
```

La lumière est calculée une fois par Blender et enregistrée dans les textures. Le navigateur n'a donc
pas d'ombres à calculer. La géométrie est dans `lieu.bin`, un format simple sur 16 bits : les formats
compressés courants (Draco, Meshopt, KTX2) demandent WebAssembly, que notre CSP interdit.
