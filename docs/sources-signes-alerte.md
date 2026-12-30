# Sources de la page « Signes d’alerte »

Pages lues le 25 décembre 2026. **Rien n’est relu par un soignant** : la page l’affiche, et `pnpm check:publication` refuse la
publication tant qu'une personne soignante ne l'a pas approuvé dans l'administration.

Les textes se corrigent dans « Pages et articles ». Ceux de départ sont dans `i18n/pages/signes-alerte.fr.json`. Chacun porte ses sources ; `tests/unit/publication.spec.ts` vérifie que ce
document les contient tous. Les phrases sont réécrites en « tu » et raccourcies : c’est cette réécriture que le soignant doit relire.

## Points à trancher par le soignant relecteur

1. **Les signes viennent surtout du Canada et des États-Unis.** ameli.fr, la Haute Autorité de Santé, 1000-premiers-jours.fr et l’INSPQ
   refusent la lecture automatique : leurs pages n’ont pas été lues, et ne sont pas citées. À comparer à la main.
2. **Saignement abondant :** le guide canadien demande de joindre un soignant, pas le 911. Faut-il dire d’appeler les urgences ?
3. **Fièvre du bébé de moins de 3 mois :** le Québec envoie aux urgences dès 38 °C, avec des nuances après un vaccin. Santé.fr parle de
   38,9 °C avant 6 mois. La page garde le seuil le plus prudent, 38 °C.
4. **Bébé tout mou :** Santé.fr demande une consultation en urgence. La page le met dans « Vois un soignant sans attendre ».
5. **Allo Parents Bébé :** le numéro vient d’une brochure de 2023 ; ses horaires restent à vérifier.
6. **Info-Santé et Info-Social :** une même ligne, le 811, avec deux choix. La formulation doit rester claire.
7. **Suisse et Belgique :** aucun document officiel lisible n’a été trouvé sur les signes après une naissance. Seuls les numéros viennent de ces pays.

## Sources

| Repère | Source | Adresse | Lue le |
| --- | --- | --- | --- |
| service-public | Service Public (France), numéros d’urgence et d’écoute | https://www.service-public.gouv.fr/particuliers/vosdroits/F33954 | 25 décembre 2026 |
| fr-3114 | 3114, numéro national de prévention du suicide (France) | https://3114.fr/3114-qui-sommes-nous/ | 25 décembre 2026 |
| fr-psycom | Agence régionale de santé Centre-Val de Loire, brochure Psycom | https://www.centre-val-de-loire.ars.sante.fr/system/files/2023-06/PSYCOM_Brochures-A5_SM_Grossesse_Parentalite_WEB-1.pdf | 25 décembre 2026 |
| fr-fievre | Santé.fr, fièvre de l’enfant (France) | https://www.sante.fr/fievre-de-lenfant | 25 décembre 2026 |
| fr-dpp | Santé.fr, baby blues, dépression et psychose après la naissance (France) | https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les | 25 décembre 2026 |
| fr-spf | Santé publique France, sur Santé.fr, baby blues et dépression | https://www.sante.fr/le-baby-blues-et-la-depression-post-partum | 25 décembre 2026 |
| be-112 | 112, service public fédéral Intérieur (Belgique) | https://112.be/fr | 25 décembre 2026 |
| be-1733 | Service public fédéral Santé publique, 1733 (Belgique) | https://www.health.belgium.be/fr/themes/sante/aide-medicale-urgente/acteurs-laide-medicale-urgente/medecin-garde | 25 décembre 2026 |
| be-suicide | Centre de Prévention du Suicide (Belgique) | https://www.preventionsuicide.be/la-ligne-decoute-0800-32-123 | 25 décembre 2026 |
| be-107 | Télé-Accueil (Belgique) | https://tele-accueil.be/ | 25 décembre 2026 |
| ch-ch | ch.ch, portail des autorités suisses | https://www.ch.ch/fr/securite-et-droit/dangers-et-urgences/ | 25 décembre 2026 |
| ch-ofsp | Office fédéral de la santé publique (Suisse) | https://www.bag.admin.ch/fr/offres-daide-sante-mentale | 25 décembre 2026 |
| qc-811 | Gouvernement du Québec, Info-Santé 811 | https://www.quebec.ca/sante/trouver-une-ressource/info-sante-811 | 25 décembre 2026 |
| qc-social | Gouvernement du Québec, Info-Social 811 | https://www.quebec.ca/sante/trouver-une-ressource/info-social-811 | 25 décembre 2026 |
| qc-866 | Suicide.ca, 1 866 APPELLE (Québec) | https://suicide.ca/bibliotheque/1866-appelle | 25 décembre 2026 |
| qc-fievre | Gouvernement du Québec, fièvre chez l’enfant | https://www.quebec.ca/sante/problemes-de-sante/a-z/fievre-chez-enfant | 25 décembre 2026 |
| ca-guide | Agence de la santé publique du Canada, guide de santé post-partum | https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf | 25 décembre 2026 |
| cdc | CDC, agence de santé publique des États-Unis, signes d’urgence pour la mère | https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf | 25 décembre 2026 |

Le 3114, Télé-Accueil, le Centre de Prévention du Suicide, La Main Tendue et 1 866 APPELLE sont des services d’écoute reconnus, et non des
ministères : leur propre site est la source la plus sûre pour leur numéro.

## Numéros

| Pays | Numéro | Texte affiché | Source |
| --- | --- | --- | --- |
| France | 15 | Samu, urgence médicale | [service-public](https://www.service-public.gouv.fr/particuliers/vosdroits/F33954) |
| France | 112 | Toutes les urgences, partout dans l’Union européenne | [service-public](https://www.service-public.gouv.fr/particuliers/vosdroits/F33954) |
| France | 114 | Par SMS, si tu es sourde, malentendante ou aphasique | [service-public](https://www.service-public.gouv.fr/particuliers/vosdroits/F33954) |
| France | 3114 | Prévention du suicide. Gratuit, jour et nuit. | [fr-3114](https://3114.fr/3114-qui-sommes-nous/) |
| France | 0 800 00 34 56 | Allo Parents Bébé, pour les parents. Horaires : À VALIDER. | [fr-psycom](https://www.centre-val-de-loire.ars.sante.fr/system/files/2023-06/PSYCOM_Brochures-A5_SM_Grossesse_Parentalite_WEB-1.pdf) |
| Belgique | 112 | Ambulance, urgence médicale | [be-112](https://112.be/fr) |
| Belgique | 1733 | Médecin de garde, si aucune vie n’est en danger. Pas encore partout. | [be-1733](https://www.health.belgium.be/fr/themes/sante/aide-medicale-urgente/acteurs-laide-medicale-urgente/medecin-garde) |
| Belgique | 0800 32 123 | Prévention du suicide. Gratuit, jour et nuit. | [be-suicide](https://www.preventionsuicide.be/la-ligne-decoute-0800-32-123) |
| Belgique | 107 | Télé-Accueil. Gratuit, jour et nuit. | [be-107](https://tele-accueil.be/) |
| Suisse | 144 | Ambulance, urgence médicale | [ch-ch](https://www.ch.ch/fr/securite-et-droit/dangers-et-urgences/) |
| Suisse | 112 | Toutes les urgences. La police te répond. | [ch-ch](https://www.ch.ch/fr/securite-et-droit/dangers-et-urgences/) |
| Suisse | 143 | La Main Tendue, jour et nuit. De 20 à 70 centimes par appel. | [ch-ofsp](https://www.bag.admin.ch/fr/offres-daide-sante-mentale) |
| Suisse | 058 261 61 61 | Pro Juventute, conseil aux parents, jour et nuit. | [ch-ofsp](https://www.bag.admin.ch/fr/offres-daide-sante-mentale) |
| Québec | 911 | Urgence, ambulance | [qc-811](https://www.quebec.ca/sante/trouver-une-ressource/info-sante-811) |
| Québec | 811 | Info-Santé, option 1 : une infirmière répond, si ce n’est pas urgent. Gratuit, jour et nuit. | [qc-811](https://www.quebec.ca/sante/trouver-une-ressource/info-sante-811) |
| Québec | 1 866 277-3553 | Prévention du suicide. Gratuit, jour et nuit. | [qc-866](https://suicide.ca/bibliotheque/1866-appelle) |
| Québec | 811 | Info-Social : une personne formée t’écoute. Gratuit, jour et nuit. | [qc-social](https://www.quebec.ca/sante/trouver-une-ressource/info-social-811) |
| Autre pays | 112 | Appelle le numéro d’urgence de ton pays. Dans toute l’Union européenne, c’est le 112. Si tu ne le connais pas, demande à quelqu’un près de toi. | [service-public](https://www.service-public.gouv.fr/particuliers/vosdroits/F33954) |

Avant tout choix de pays, la page montre : France 15, Belgique 112, Suisse 144, Québec 911.

## Pour toi

| Rubrique | Texte affiché | Source |
| --- | --- | --- |
| Appelle les urgences | Tu as du mal à respirer. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Appelle les urgences | Tu as mal dans la poitrine. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Appelle les urgences | Tu tousses du sang. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF |
| Appelle les urgences | Tu as des convulsions. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF |
| Appelle les urgences | Tu t’évanouis ou tu perds connaissance. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Appelle les urgences | Tu penses à te faire du mal, ou à faire du mal à ton bébé. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Vois un soignant | Tu saignes beaucoup : une serviette trempée en une heure, deux fois de suite. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 9 du PDF |
| Vois un soignant | Tu perds un caillot plus gros qu’une prune ou qu’un œuf. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 9 du PDF |
| Vois un soignant | Tes pertes sentent mauvais. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 9 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Vois un soignant | Tu as 38 °C ou plus. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 9 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Vois un soignant | Tu as très mal à la tête, ou ta vue se trouble. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Vois un soignant | Ta jambe ou ton aine est gonflée, rouge ou douloureuse. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Vois un soignant | Ton visage, tes mains ou tes pieds gonflent. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Vois un soignant | Tu as très mal au ventre et ça ne passe pas. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 9 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Vois un soignant | Tu as des vertiges, ou tu vomis et tu ne gardes pas les liquides. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Si tu es encore enceinte | Ton bébé bouge moins, ou ne bouge plus. | [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Si tu es encore enceinte | Tu saignes, ou tu as des pertes inhabituelles. | [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |

## Pour ton bébé

| Rubrique | Texte affiché | Source |
| --- | --- | --- |
| Appelle les urgences | Il a du mal à respirer ou à avaler. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 52 du PDF |
| Appelle les urgences | Il s’étouffe. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 52 du PDF |
| Appelle les urgences | Son visage ou ses lèvres sont bleus, gris ou très pâles. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 52 du PDF ; [fr-fievre](https://www.sante.fr/fievre-de-lenfant) |
| Appelle les urgences | Il est inconscient, ou il ne réagit pas quand il est éveillé. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 52 du PDF ; [fr-fievre](https://www.sante.fr/fievre-de-lenfant) |
| Appelle les urgences | Il a des convulsions. | [fr-fievre](https://www.sante.fr/fievre-de-lenfant) |
| Appelle les urgences | Sa langue, sa bouche ou sa gorge est enflée, ou son cri est rauque. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 52 du PDF |
| Appelle les urgences | Il a peut-être avalé un médicament, un produit, de l’alcool ou une drogue. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 52 du PDF |
| Vois un soignant | Il a moins de 3 mois et 38 °C ou plus, température prise dans les fesses. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 51 du PDF ; [qc-fievre](https://www.quebec.ca/sante/problemes-de-sante/a-z/fievre-chez-enfant) |
| Vois un soignant | Il boit peu et il est très endormi, difficile à réveiller. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 51 du PDF |
| Vois un soignant | Il est tout mou. | [fr-fievre](https://www.sante.fr/fievre-de-lenfant) |
| Vois un soignant | Il respire vite, même au calme, ou il force pour respirer. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 51 du PDF |
| Vois un soignant | Il n’a pas fait pipi depuis 24 heures. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 51 du PDF |
| Vois un soignant | Il vomit souvent, en jet. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 51 du PDF |
| Vois un soignant | Il pleure tout le temps et rien ne le console. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 51 du PDF |

## Pour ton moral

| Rubrique | Texte affiché | Source |
| --- | --- | --- |
| Mots | Après une naissance, on peut passer par toutes sortes d’émotions. Tu n’as pas à en avoir honte. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 28 du PDF ; [fr-spf](https://www.sante.fr/le-baby-blues-et-la-depression-post-partum) |
| Mots | La dépression après une naissance est une maladie, et elle se soigne. En parler tôt aide à aller mieux plus vite. | [fr-spf](https://www.sante.fr/le-baby-blues-et-la-depression-post-partum) ; [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 28 du PDF |
| Appelle les urgences | Tu penses à te faire du mal, à faire du mal à ton bébé ou à quelqu’un d’autre. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 33 du PDF ; [cdc](https://www.cdc.gov/hearher/docs/pdf/other-languages/conversation-guides/Hear-Her-Womens-Conv-Guide-Final-9-1-21_French.pdf) |
| Appelle les urgences | Tu vois ou tu entends des choses que les autres ne voient pas et n’entendent pas. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 31 du PDF ; [fr-dpp](https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les) |
| Appelle les urgences | Tu es très agitée, ou tes idées s’embrouillent d’un coup. | [fr-dpp](https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les) |
| Vois un soignant | Tu es triste ou découragée depuis plus de deux semaines. | [fr-dpp](https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les) ; [fr-spf](https://www.sante.fr/le-baby-blues-et-la-depression-post-partum) |
| Vois un soignant | Tu n’as plus envie de rien, ou plus d’énergie. | [fr-dpp](https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les) ; [fr-spf](https://www.sante.fr/le-baby-blues-et-la-depression-post-partum) |
| Vois un soignant | Tu te sens coupable, ou incapable de t’occuper de ton bébé. | [fr-dpp](https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les) ; [fr-spf](https://www.sante.fr/le-baby-blues-et-la-depression-post-partum) |
| Vois un soignant | Tu n’arrives pas à dormir, même quand ton bébé dort. | [fr-dpp](https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les) ; [fr-spf](https://www.sante.fr/le-baby-blues-et-la-depression-post-partum) |
| Vois un soignant | Tu as du mal à créer un lien avec ton bébé. | [fr-dpp](https://www.sante.fr/depression-post-partum-baby-blues-ou-psychose-puerperale-comment-reconnaitre-et-surmonter-les) |
| Appelle les urgences | Ne reste pas seule, ni seule avec ton bébé. | [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 31 du PDF |

## Fin de page

« Cette liste n’est pas complète. Quelque chose t’inquiète et n’y est pas ? Appelle quand même. » : [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 14 du PDF ; [ca-guide](https://www.canada.ca/content/dam/phac-aspc/documents/services/child-infant-health/postpartum-health-guide/guide-sante-post-partum.pdf), page 52 du PDF.
