# Points à faire valider par un juriste

Liste technique, établie à l'étape 2 (décembre 2026). Elle ne contient aucun avis juridique.
Elle complète la partie « Points à valider par un juriste » du [cahier des charges](cahier-des-charges.md).

## Ce qui reste après la suppression d'un compte

La commande est conservée, sans lien vers le compte ni le groupe. Il y reste :

- **Commande :** offre achetée, total, devise, nombre d'échéances, statut, version et date
  d'acceptation des conditions de vente et de la charte, dates de création et de modification, doula de l'appel et
  doula qui accompagnait. La carte gardée par le prestataire est oubliée à la suppression.
- **Paiements :** numéro d'échéance, montant, devise, statut, date prévue, date de paiement,
  identifiants du prestataire pour chaque essai et chaque paiement.
- **Remboursements :** montant, devise, statut, motif choisi dans une liste, dates, identifiant du prestataire.
- **Proposition et journal des ventes :** offre, prix, dates, actions et montants. Ni nom, ni e-mail.

À savoir :

- Ces identifiants permettent de retrouver la personne chez le prestataire de paiement. La commande n'est donc pas anonyme.
- L'offre achetée peut révéler une grossesse ou une naissance récente.

## Données ajoutées par la connexion (étape 3E)

- **Base :** secret chiffré de l'application de codes, empreintes des codes de secours et date de leur
  utilisation. Effacés avec le compte.
- **Redis :** empreinte de l'e-mail et de l'adresse IP pour les limites, 25 heures au plus ; sessions,
  90 jours au plus. Coupées à la suppression du compte.
- **Journal du serveur :** identifiant interne du compte et empreinte raccourcie de l'adresse IP, à chaque
  connexion. Ces lignes restent après la suppression du compte.
- **Cookies :** `__Host-session` et `__Host-login`, nécessaires à la connexion. Aucun suivi.

## Données ajoutées par « Mon compte » (étape 3F)

- **Accords :** type, version du texte, date d'accord et date de retrait. L'historique reste tant que le compte existe.
- **Retrait de l'accord de santé :** efface la date prévue, la date de naissance et les envois hebdomadaires. La
  date d'une pause reste, sans sa raison.
- **Redis :** type approximatif et dernière activité de chaque appareil, le temps de la session ; nouvelle adresse
  e-mail chiffrée, 10 minutes au plus.
- **Journal du serveur :** changement d'adresse, export et suppression, avec l'identifiant interne. Jamais un accord ni une date.
- **Export :** toutes les données de la mère, en JSON. N'y sont pas : les identifiants du prestataire de paiement, les liens de visio,
  les secrets de connexion, le nom de la doula et le journal du serveur.

Les textes des deux accords et celui de la suppression, dans `i18n/locales/fr.json`, sont **À VALIDER**.

## Données ajoutées par l'appel découverte (étape 5)

- **Appel :** prénom, e-mail, façon de s'appeler, numéro si l'appel est par téléphone, fuseau horaire, date, heure et état
  (prévu, annulé, fait, absente). Aucune question de santé, aucun champ libre pour la mère. La doula de l'appel les voit. L'administrateur ne voit que le prénom, l'heure et l'état.
- **Messages :** type et date de chaque e-mail. Le mot de la doula, écrit en annulant, est effacé de la base une fois envoyé.
- **Avant la confirmation de l'adresse :** rien dans la base. Le prénom, l'adresse et le numéro attendent quinze minutes au plus dans Redis, puis disparaissent.
- **Redis :** empreinte de l'e-mail et de l'adresse IP pour les limites, 25 heures au plus ; heures déjà bloquées, sans nom ni e-mail.
- **Journal du serveur :** réservation, déplacement et annulation, avec l'empreinte raccourcie de l'adresse IP. Ni nom, ni e-mail, ni numéro.
- **Compte :** l'export contient les appels pris avec la même adresse. Supprimer le compte les efface ; un appel à venir est annulé
  et la doula est prévenue.
- **Suppression automatique :** proposée à **365 jours, À VALIDER par un juriste**. Elle reste **désactivée** tant que la durée n'a pas de
  relecture notée dans les réglages **et** que l'administrateur ne l'a pas activée à part, après avoir vu le nombre d'appels concernés. Elle ne touche que les appels terminés ou annulés dont l'adresse n'appartient à
  aucun compte. `pnpm calls:simulate` dit combien d'appels seraient effacés, sans rien effacer.

## Données ajoutées par l'administration (étape 5B)

- **Doula :** état (invitée, active, désactivée). Invitation : empreinte du jeton et date de fin, effacée dès l'usage. Une invitation annulée
  efface le compte s'il n'a jamais servi.
- **Doula désactivée :** son compte, ses appels passés et ses messages restent, pour l'historique.
- **Journal de l'administration :** identifiant interne de la personne, action, date, nombres et états. Ni nom, ni e-mail, ni donnée de santé. Il ne
  s'efface pas depuis l'application. **Durée À VALIDER.**
- **Réglages :** adresse de contact, délais, durée de conservation, nom et date de relecture du juriste. Remplir ces champs
  ne suffit pas à effacer les anciens appels : l'activation est un second geste, avec une vérification récente.
- **Message « ta doula a changé » :** identifiants de la mère et de sa nouvelle doula, dates d'envoi. Effacé avec le compte de la mère.
- **Visible par l'administrateur :** prénom, heure et état des appels ; prénom et offre des clientes à confier. Ni e-mail, ni numéro, ni date de grossesse.
- **Changement de doula :** la nouvelle doula voit le prénom, le fuseau et les rendez-vous à venir. Jamais les anciens messages sans l'accord de la mère.

## Données ajoutées par la vente (étape 6A)

- **Proposition :** appel, offre, groupe, prix, nombre d'échéances, dates. Lien personnel : seule l'empreinte du jeton est gardée.
- **Compte :** créé après le premier paiement avec le prénom, l'e-mail et le fuseau de l'appel. Aucun accord de santé n'est supposé.
- **Carte :** aucun numéro ne passe par le site. Seule une référence du prestataire est gardée, le temps des échéances.
- **Doula de l'appel :** elle voit « envoyée », « acceptée » ou « expirée ». Si une autre doula accompagne, elle ne garde que son appel passé.
- **Administrateur :** prénom, offre, montants, échéances et motifs choisis dans une liste. Ni e-mail, ni texte libre.
- **Relevé comptable :** numéros, offres, doulas et montants, sans nom de cliente.
- **Compte supprimé avant la dernière échéance :** règle appliquée, **À VALIDER par un juriste** : tout prélèvement s'arrête, l'accès se
  ferme, la trace comptable reste sans lien vers le compte, l'administrateur est prévenu. Rien n'est remboursé ni réclamé automatiquement.

## Données confiées à Stripe (étape 6B)

**À VALIDER par un juriste** avant tout paiement réel. Aujourd'hui, seul le bac à sable est utilisé.

- **Rôle :** Stripe serait sous-traitant pour le paiement, et peut-être responsable de certains traitements (fraude, obligations bancaires).
- **Ce que nous lui envoyons :** e-mail, montant, devise, numéro de vente et numéro d'essai. Rien sur la grossesse ni sur l'offre.
- **Ce que la mère lui donne elle-même :** sa carte, et parfois son nom et son pays.
- **En trois fois :** la carte est gardée chez Stripe avec un accord à part (`orders.card_accepted_at`), puis effacée avec la cliente.
- **Ce qui reste chez Stripe :** l'historique des paiements, avec l'e-mail donné pour le reçu. Nous ne pouvons pas l'effacer nous-mêmes.
- **Dans notre base :** références des paiements, contestations (montant, état, date limite) et numéros d'événements, sans contenu.

## Données ajoutées par le programme (étape 7)

- **Progression :** pour chaque module, dernier endroit de la vidéo, de l'audio et du texte, dates, et « terminé ». Pas d'historique : seule la dernière position reste.
- Elle peut dire ce qui préoccupe une mère. Ni la doula, ni l'administrateur ne la lisent. Elle est dans l'export et disparaît avec le compte.
- **Administrateur :** nombre de mères par module, arrondi par cinq, rien sous cinq.
- **Référence** sur les vidéos : huit caractères de l'identifiant du compte. Elle permet à l'entreprise de retrouver la cliente.
- **Mode nuit :** un cookie qui ne dit que « jour » ou « nuit ».
- **Étape 13 :** le service vidéo recevra l'adresse IP de la mère et le nom du fichier.

## Données ajoutées par le suivi (étape 8)

- **Messages :** texte chiffré, date, lu ou non, corrigé ou non. Dans l'export de la mère. Effacés avec son compte, réponses de la doula comprises.
- **Accord de partage :** quand la mère laisse sa nouvelle doula lire les anciens échanges, et quand elle le retire.
- **Rendez-vous :** dates, « fait », « absente » ou « annulé », nombre de changements. **Séances :** anciennes dates, sans nom.
- **Demande d'aide :** quelle doula, quand, et quand l'administrateur a répondu. Ni la cliente, ni la raison.
- **Réponses types :** écrites par la doula. Elles ne doivent nommer personne.
- **Brouillon :** sur l'appareil seulement, 7 jours au plus.
- **Conservation des messages :** aucune suppression automatique tant que la durée n'est pas relue ici, puis activée. Jamais pendant un accompagnement en cours.

## Données ajoutées par la pause et le message de la semaine (étape 9)

- **Pause :** une date de début, une date de reprise, et si la mère accepte d'être contactée. Jamais de raison. Le seul fait d'être en pause peut laisser deviner une perte.
- **Mot de la doula après un appel ou une annulation :** lisible 30 jours dans l'espace de la mère, puis effacé. Il n'est plus écrit dans l'e-mail. Il est dans l'export.
- **Adresses qui refusent un e-mail :** le compte, la date et la sorte de refus, sans recopier l'adresse. Effacés après 30 jours, au premier e-mail reçu, au changement d'adresse et avec le compte. Hors de l'export : c'est un constat technique.
- **Message de la semaine :** canal, jour, moment, et la liste des messages reçus, donc l'étape de la grossesse. Effacés à la reprise et à la suppression du compte.
- **Notifications :** une adresse donnée par Apple, Google, Mozilla ou Microsoft, liée à l'appareil. Ces entreprises savent qu'une notification part, pas ce qu'elle dit.
- **Accord sur les dates :** le texte dit maintenant qu'un message part chaque semaine (version `sante-2`), et propose de ne rien recevoir au même endroit (version `sante-3`, étape 10). Un accord donné avant n'est pas redemandé.
- Tout est dans l'export et disparaît avec le compte.

## Données ajoutées par les contenus et les relecteurs (étape 10)

- **Relecteur :** prénom, e-mail, nom complet, qualité, accord pour les montrer. Le nom et la qualité restent avec chaque approbation, même après son départ : ils prouvent la relecture.
- **Doula :** portrait, présentation, parcours, formation, langues, et la date de son accord pour la photo. Un accord retiré enlève le profil du site ; le texte reste dans son brouillon.
- **Avis :** prénom ou initiale, texte exact, date de l'accord écrit. L'accord lui-même se garde en dehors du site. « Effacer » supprime l'avis pour toujours.
- **Fichiers :** position GPS et autres données cachées retirées des images à la réception.
- Aucune donnée d'une mère. Rien ne s'ajoute donc à son export ni à la suppression de son compte. Aucun écran ne supprime un compte de l'équipe : à décider ci-dessous.

## Données ajoutées par « Mon carnet » (étape 11)

- **Plans et rendez-vous médicaux :** chiffrés. Ce sont des données de santé. Ils peuvent aussi nommer des proches, avec un numéro : ces personnes n'ont rien accepté et ne sont pas prévenues.
- **En clair :** type de plan, date du rendez-vous, rappel choisi, à qui et quand un élément a été partagé.
- **Accord `carnet-1` :** demandé avant la première réponse. Le retirer efface tout le carnet.
- **Conservation, À VALIDER :** aujourd'hui, jusqu'à ce que la mère efface, retire son accord ou supprime son compte. L'accès au programme peut se terminer avant. Aucune suppression automatique.
- **Sauvegardes :** un texte effacé reste chiffré dans les anciennes sauvegardes, le temps qu'elles durent.
- Tout est dans l'export et disparaît avec le compte.

## Données ajoutées par les nouvelles interfaces (étape 12B)

- **Compte gratuit :** prénom, e-mail, fuseau, pays déduit du fuseau, version de la charte et de la confidentialité acceptées, et la date. Une demande jamais confirmée disparaît en dix minutes.
- **Après un appel :** la date à laquelle la doula a noté « pas adapté ». Ni raison, ni texte. La mère ne le voit pas à l'écran ; c'est dans son export.
- **Résumé de séance :** un message chiffré comme les autres, lié au rendez-vous.
- **« Pour commencer » masqué :** une date. Aucune donnée intime.
- **Accords réécrits au « vous » :** `sante-4`, `informations-2`, `carnet-2`. Le sens n'a pas changé ; un accord donné avant n'est pas redemandé (question 35).

## Données ajoutées par les appels, l'agenda et les rappels (étape 12C)

- **Appel dans le site :** le son et l'image passent par notre serveur et n'y restent pas. La discussion écrite va d'un navigateur à l'autre ; elle disparaît à la fin.
- **Présence :** heure d'arrivée et de départ de chaque personne, sous un numéro au hasard ; début et fin de l'appel. Dans l'export. Effacées avec le compte.
- **Incidents techniques :** type et heure, 30 jours. Sans nom.
- **Questions préparées :** chiffrées, sous l'accord « Mon carnet » (`carnet-3`). La doula ne voit que celles que la mère partage. Retirer l'accord les efface.
- **Mot de la doula après un appel « pas adapté » :** envoyé par e-mail, puis effacé de la base. **Note de la doula :** facultative et courte. Elle est prévenue, en l'écrivant, que la mère la lira dans son export.
- **Agenda :** le fichier et les liens Google et Outlook ne contiennent qu'un titre neutre, la date et l'heure. Toucher un de ces liens donne ces informations à Google ou Microsoft.
- **Rappels :** la date de chaque envoi, pour ne jamais l'envoyer deux fois.
- **Enregistrement du son (éteint) :** fichier chiffré, date et version de l'accord, début, fin, date d'effacement. Un refus n'est pas gardé en base : un drapeau sans nom reste six heures dans Redis, pour ne pas redemander.
  Effacé par la mère, après 30 jours (**À VALIDER**), ou avec le compte. L'export donne la liste et un lien vers chaque fichier. Détail et questions : [dossier-juriste.md](dossier-juriste.md), partie 6.

## Données ajoutées par la mise en ligne (étape 13A)

- **Comptes supprimés :** numéro interne et jour, dans `account_erasures` et dans une liste à côté des sauvegardes. Sert seulement à refaire la suppression après une restauration. Durée : un peu plus que celle des sauvegardes.
- **Fréquentation :** totaux par jour dans `usage_days`, 13 mois. Ni personne, ni adresse, ni cookie.
- **E-mails refusés :** le compte, le type d'envoi et la raison. Pas le texte.
- **Suivi technique :** nombres seulement, 15 jours. Erreurs filtrées, 30 jours.
- **Journal de Caddy :** pages demandées, sans la partie après « ? », avec une adresse IP raccourcie. Taille limitée, donc quelques jours ou semaines.

## Questions à poser

1. Peut-on conserver ces données après la suppression du compte, et combien de temps ?
2. Combien de temps garder un appel découverte (prénom, e-mail, numéro, date) qui n'a pas mené à un achat ? Valeur proposée : 365 jours.
3. La preuve des consentements est effacée avec le compte. Faut-il en garder une trace, et sous quelle forme ?
4. Que faire des données qui restent chez le prestataire de paiement et dans les sauvegardes ?
5. Une cliente supprime son compte avant la fin d'un paiement en trois fois : la règle appliquée (tout s'arrête, rien n'est réclamé) convient-elle ?
6. Le pays de facturation est facultatif. Est-il obligatoire pour la TVA ?
7. L'acceptation des conditions de vente est prouvée par leur version et une date. Est-ce suffisant ?
8. À la suppression du compte, toute la conversation disparaît, réponses de la doula comprises. Est-ce acceptable ?
9. Les plans, notes, messages et dates de grossesse sont-ils des données de santé qui imposent un
   hébergeur certifié HDS ou un chiffrement particulier ?
10. Combien de temps garder le journal des connexions, y compris après la suppression d'un compte ?
11. Les textes d'accord (santé, messages d'information) sont-ils suffisants ? Faut-il un lien vers la politique de confidentialité ?
12. L'export doit-il aussi contenir les identifiants du prestataire et les lignes du journal ?
13. Après un retrait d'accord, peut-on garder les plans, notes et messages déjà écrits, qui peuvent parler de santé ?
14. Un appel découverte chez une doula peut laisser deviner une grossesse. Le prénom, l'e-mail et la date sont-ils des données de santé ?
15. Combien de temps garder le journal de l'administration et le compte d'une doula partie ?
16. Quel contrat lie l'entreprise à chaque doula pour les données des mères : salariée, sous-traitante ou responsable conjointe ?
17. Si l'entreprise est en Suisse : quelles règles suisses et européennes s'appliquent, et faut-il un représentant dans l'Union européenne ?
18. Peut-on confier une cliente à une autre doula sans lui demander son accord d'abord, en la prévenant par e-mail ?
19. Quel délai et quelle formule pour le droit de rétractation, quand l'accès s'ouvre tout de suite après le paiement ?
20. Les prix affichés comprennent-ils une taxe, et laquelle, pour une entreprise suisse qui vend en euros ?
21. Le relevé bancaire et les e-mails restent neutres. Quelles mentions un reçu doit-il quand même porter ?
22. Peut-on suspendre le programme après 7 jours de retard et deux rappels ?
23. La progression dans un module sur le corps ou le moral est-elle une donnée de santé ? Faut-il un accord à part ?
24. Peut-on afficher une référence de la cliente sur les vidéos, et comment l'en informer ?
25. Que doit dire le contrat avec le service vidéo ? Voir [comparaison-video.md](comparaison-video.md).
26. Combien de temps garder les messages après la fin de l'accompagnement ?
27. La procédure « doula inquiète » (appeler les urgences, puis l'administrateur) convient-elle ? Que doit faire la doula si la mère ne répond plus ? À relire aussi par un soignant.
28. Fermer la réservation après deux absences, et ne pas décompter une absence : ces règles doivent-elles être dans les conditions de vente ?
29. Le délai de réponse affiché (24 heures ouvrées) engage-t-il l'entreprise ?
30. La mère peut-elle refuser une nouvelle doula, et que devient alors son achat ?
31. Pendant une pause, rien n'est prélevé ni relancé ; à la reprise, chaque échéance recule de la durée de la pause, sept jours au moins, avec une nouvelle annonce. Est-ce valable ? Faut-il l'écrire dans les conditions de vente ?
32. Une pause très longue : jusqu'à quand attendre les échéances restantes ? L'administrateur peut-il y renoncer ?
33. Décidé à l'étape 10 : une pause prolonge la fin d'accès de sa durée exacte, et plusieurs pauses s'additionnent. Cette règle doit-elle figurer dans les conditions de vente ?
34. Le fait d'être en pause est-il une donnée de santé ? La doula et l'administrateur peuvent-ils le voir sans autre accord ?
35. Faut-il redemander leur accord aux mères qui ont accepté l'ancien texte ?
36. Un relecteur ou une doula qui part : combien de temps garder son nom avec ses approbations, son profil et ses anciennes photos ?
37. Quel contrat et quelles garanties avec Stripe, et dans quels pays les données peuvent-elles aller ? Faut-il citer Stripe dans la politique de confidentialité et les conditions de vente ?
38. L'accord pour garder la carte et les deux débits suivants (texte dans `sale.card`) est-il suffisant ?
39. Pendant une contestation, l'accès reste ouvert. Perdue, l'administrateur peut le fermer. Est-ce permis, et faut-il l'écrire dans les conditions de vente ?
40. Quelles preuves peut-on envoyer à une banque sans révéler une donnée de santé ?
41. L'accord « Mon carnet » est-il suffisant pour ces données de santé ? Peut-on tout effacer quand il est retiré ?
42. Combien de temps garder un carnet après la fin de l'accompagnement ?
43. La mère note le prénom et le numéro d'un proche. Faut-il l'informer d'une obligation envers cette personne ?
44. Le partage avec la doula demande-t-il un accord écrit plus complet que le bouton daté d'aujourd'hui ?
45. Règle ajoutée à l'étape 12 : une pause courte, ou répétée dans les 30 jours, recule les échéances de sa durée exacte, sans les sept jours en plus. Est-ce valable ?
46. Une analyse d'impact (AIPD) est-elle obligatoire avant l'ouverture ?
47. Que faire, et en combien de temps, en cas de fuite de données ? Qui prévenir, dans chaque pays ?
48. Un service qui signale les erreurs (Sentry ou autre) recevrait des données techniques. À quelles conditions l'ajouter ?

49. Un compte gratuit accepte la charte et la confidentialité en une seule case. Est-ce suffisant ? Que faire si elles changent ensuite ?
50. Combien de temps garder un compte gratuit qui ne sert plus ?
51. La doula note qu'un accompagnement n'est pas adapté. Faut-il le dire à la mère, au-delà de son export ?

52. L'accord pour enregistrer le son d'un rendez-vous, donné dans la salle, est-il valable et vraiment libre ?
53. Faut-il l'accord des autres personnes qu'on entend dans la pièce ?
54. Combien de temps garder un enregistrement ? Valeur proposée : 30 jours.
55. Que faire d'un enregistrement effacé qui reste, chiffré, dans une ancienne sauvegarde ?
56. La doula, enregistrée elle aussi, a-t-elle des droits sur le fichier ?
57. Un enregistrement est-il une preuve que l'entreprise pourrait devoir garder ou donner ?
58. La note facultative de la doula après un appel « pas adapté » : est-il permis de la garder, et combien de temps ?
59. Combien de temps garder les heures d'arrivée et de départ à un appel ?
60. Un lien vers Google Agenda ou Outlook demande-t-il une information de plus à la mère ?

Le résumé pour un premier rendez-vous est dans [dossier-juriste.md](dossier-juriste.md).
