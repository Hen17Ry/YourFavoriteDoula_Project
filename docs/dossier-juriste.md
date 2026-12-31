# Dossier pour le juriste

Écrit le 29 décembre 2026, à partir du code. **Tout est À VALIDER.** Ce dossier décrit ce que fait le site. Il ne donne aucun avis juridique.
Les détails de chaque étape et les 60 questions sont dans [points-juridiques.md](points-juridiques.md).

## 1. Le projet en cinq lignes

- Un site accompagne des femmes de la fin de grossesse aux trois mois du bébé, avec de vraies doulas. Aucun acte médical.
- Lancement prévu en français : France, Belgique, Suisse, Québec.
- L'entreprise n'est pas encore enregistrée, probablement en Suisse.
- Le site n'est pas en ligne. Aucune vraie cliente, aucun argent réel.
- Hébergement prévu : un serveur Hostinger, dans l'Union européenne.

## 2. Les données, leur raison et leur durée

Les durées sont des **propositions**. Aujourd'hui, seule la suppression demandée par la mère efface ses données.

| Données | Pourquoi | Sensibles ? | Qui les voit | Durée proposée |
| --- | --- | --- | --- | --- |
| Prénom, e-mail, pays, fuseau | Compte et connexion | Non, mais l'inscription peut révéler une grossesse | Elle ; sa doula, sans l'e-mail | Vie du compte, puis à décider s'il ne sert plus |
| Appel découverte : prénom, e-mail, numéro, heure | Fixer l'appel | Peut révéler une grossesse | Sa doula ; l'administrateur voit prénom et heure | 365 jours sans achat |
| Date prévue, date de naissance | Le bon message, la bonne semaine | **Oui** | Elle seule | Jusqu'au retrait de l'accord |
| Plans, rendez-vous médicaux, notes | Son carnet | **Oui**, chiffrées | Elle ; sa doula, seulement ce qu'elle partage | Jusqu'au retrait de l'accord, puis à décider |
| Prénom et numéro d'un proche, dans un plan | L'aider à s'organiser | Personne extérieure | Comme le plan | Comme le plan |
| Présence à un appel : arrivée, départ | Fixer la suite, comprendre une panne | Peut révéler une grossesse | Elle, dans son export | Vie du compte ; incidents 30 jours |
| Questions préparées pour un appel | Ne rien oublier | **Oui, souvent**, chiffrées | Elle ; sa doula, celles qu'elle partage | Jusqu'au retrait de l'accord « Mon carnet » |
| Note de la doula après un appel « pas adapté » | Se souvenir de la suite | Peut-être | La doula ; la mère, dans son export | Comme l'appel |
| **Son d'un rendez-vous (éteint)** | Réécouter | **Oui**, chiffré | Elle et sa doula actuelle | 30 jours |
| Messages avec la doula | Le suivi | **Oui, souvent**, chiffrés | Elle et sa doula actuelle | 365 jours après la fin de l'accompagnement |
| Pause | Tout arrêter après un changement | **Peut révéler une perte** | Elle ; sa doula et l'administrateur voient « en pause » | Vie du compte |
| Progression du programme | Reprendre au bon endroit | Peut-être | Elle seule | Vie du compte |
| Commandes, paiements, remboursements, contestations | Vente et comptabilité | L'offre peut révéler une naissance | Elle ; l'administrateur | Durée légale comptable, à préciser par pays |
| Accords donnés et retirés | Preuve | Non | Elle | Vie du compte. En garder une trace après ? |
| Adresse de notification de l'appareil | Rappels choisis | Non | Personne | Jusqu'à la déconnexion |
| Journal du serveur : numéro interne, empreinte de l'adresse IP | Sécurité | Non | Qui gère le serveur | 90 jours |
| Journal de l'administration | Savoir qui a fait quoi | Non | L'administrateur | 3 ans |

## 3. Le trajet d'une donnée de santé

Suivi par un test, `tests/e2e/privacy.api.spec.ts`, avec un mot témoin écrit dans un plan, un rendez-vous et un message.

| Endroit | Ce qu'on y trouve |
| --- | --- |
| Base | Textes chiffrés. **En clair :** la date prévue, la date d'un rendez-vous médical, le type de plan, à qui un élément est partagé |
| Redis et file d'attente | Rien : seulement des numéros internes |
| Journaux | Rien |
| E-mails et notifications | Texte neutre. Le message de la semaine se lit dans l'espace, plus dans l'e-mail. Reste visible : le nom du site, qui dit le genre de service |
| Mémoire du navigateur | Pages jamais gardées. Un brouillon de message reste 7 jours sur l'appareil, ou jusqu'à la déconnexion |
| Fichier exporté ou feuille imprimée | Tout, en clair. La mère en devient responsable, et l'écran le dit |
| Sauvegardes | La même chose que la base, dans un fichier chiffré en entier, 30 jours. La clé qui l'ouvre n'est pas sur le serveur |

## 4. Ce qui reste après la suppression du compte

| Reste | Où | Pourquoi |
| --- | --- | --- |
| Commande, paiements, remboursements, sans nom ni lien vers le compte | Base | Comptabilité |
| Numéros du paiement chez Stripe | Base | Retrouver un paiement contesté. **Ils permettent encore de retrouver la personne chez Stripe** |
| Historique du paiement, avec l'e-mail | Stripe | Nous ne pouvons pas l'effacer nous-mêmes |
| Empreinte de l'e-mail pour les limites | Redis, 25 heures au plus | Éviter les abus |
| Lignes de sécurité avec l'ancien numéro interne | Journal du serveur | Sécurité |
| Copie complète | Anciennes sauvegardes, 30 jours | Si l'une est restaurée, chaque compte supprimé depuis est supprimé de nouveau avant la réouverture |
| Numéro interne et jour de la suppression, sans nom ni e-mail | Base et liste à part, le temps des sauvegardes | Refaire la suppression après une restauration |
| E-mails déjà reçus | Boîtes de la mère et de la doula ; Resend, 30 jours | Hors de notre portée |

## 5. Qui reçoit des données

| Service | Ce qu'il reçoit | Pays | État |
| --- | --- | --- | --- |
| Hébergeur (Hostinger prévu) | Tout | Union européenne à choisir. **Hébergeur certifié HDS nécessaire ?** | Installation prête, rien en ligne |
| Stripe | E-mail, montant, carte donnée directement chez lui | À préciser dans son contrat ; transferts possibles hors d'Europe | Bac à sable seulement |
| Resend (e-mails) | Adresse, prénom, texte de chaque e-mail, heure d'un rendez-vous, montant d'un reçu. Jamais un message, un carnet ni une étape de grossesse | Envoi depuis l'Irlande, **mais compte et contenu gardés aux États-Unis, 30 jours** | Branché, jamais utilisé en vrai |
| Bunny Stream | Adresse IP, vidéo regardée | Slovénie, stockage à Francfort | Branché, éteint sans clés |
| GlitchTip (erreurs) | Rien ne sort : il tourne sur notre serveur. Il reçoit l'endroit de l'erreur dans le code, jamais un texte, un e-mail, une adresse IP ni un formulaire. 30 jours | Celui de l'hébergeur | Installé avec le serveur |
| Contrôle extérieur (UptimeRobot proposé) | L'adresse publique du site, rien d'autre | À préciser | À choisir |
| GitHub | Le code et les programmes construits. Aucune donnée de personne | États-Unis | Prêt |
| Apple, Google, Mozilla, Microsoft | Qu'une notification part vers un appareil. Son texte est chiffré | États-Unis | Seulement si la mère l'active |
| Appels vidéo | Le son et l'image passent par notre propre serveur, sans y rester | Celui de l'hébergeur | Personne d'autre ne les reçoit |
| Service de visio de la doula | Ce que la mère y donne | Selon la doula | Secours seulement, éteint au départ |
| Google Agenda, Outlook | Titre neutre, date, heure, si la mère touche ce lien | États-Unis | Seulement à sa demande |
| Sauvegarde hors du serveur | Tout, chiffré avant de partir | Stockage européen à choisir | Prête, éteinte |

Aucune publicité, aucune mesure d'audience, aucune police ni image venue d'un autre site. Un test le vérifie sur chaque page.

## 6. L'enregistrement du son : à décider avant de l'activer

Il est écrit et éteint. Personne ne peut l'activer par erreur : le service n'est pas installé. **Rien ne doit être enregistré avant vos réponses.**

**L'appel lui-même** n'est pas enregistré : le son et l'image traversent notre serveur et n'y restent pas. Ils sont chiffrés entre chaque personne et le serveur, pas « de bout en bout ». Le nouvel
enregistreur est un programme séparé, **absent de l'installation du serveur**.

**Ce qu'il fait :** le son d'un rendez-vous individuel, jamais un appel découverte ni un groupe. La doula demande, la mère accepte ou refuse dans la salle. L'accord est daté, porte la version du
texte et vaut pour cet appel. Un refus n'est pas gardé. Un voyant reste visible, chacune peut arrêter. Le fichier est chiffré, la mère et sa doula actuelle l'écoutent, la mère peut l'effacer. Il
s'efface après 30 jours. Il est cité dans l'export, avec un lien pour le télécharger, et disparaît avec le compte. Ni transcription, ni analyse.

**Le texte montré à la mère** (`enregistrement-1`) est dans `i18n/pages/appel.fr.json`, partie `recording.consent`.

- [ ] Cet accord donné dans la salle suffit-il pour une donnée de santé ? Est-il vraiment libre, face à sa doula ?
- [ ] Une autre personne parle dans la pièce : partenaire, enfant, sage-femme. Faut-il son accord ?
- [ ] La doula est enregistrée aussi. Son contrat doit-il le prévoir ?
- [ ] 30 jours : la bonne durée ? Un enregistrement effacé reste, chiffré, dans les anciennes sauvegardes.
- [ ] La mère efface seule. La doula doit-elle pouvoir le demander ? Et si une plainte est en cours ?
- [ ] Un enregistrement où la mère parle d'un danger : quelle obligation ?
- [ ] Québec, Suisse, Belgique : quelles règles différentes ?
- [ ] La doula change : l'ancienne perd l'accès, la nouvelle ne l'a pas non plus. Est-ce juste ?

## 7. Les questions les plus urgentes

1. **Hébergement :** ces données imposent-elles un hébergeur certifié HDS en France ? La réponse décide du serveur.
2. **Pays de l'entreprise :** quelles lois, quel représentant dans l'Union européenne, quelle TVA ?
3. **Accords :** les textes « dates » et « Mon carnet » suffisent-ils ?
4. **Analyse d'impact (AIPD) :** est-elle obligatoire avant l'ouverture ?
5. **Doulas :** salariées, sous-traitantes ou responsables avec nous ? Quel contrat ?
6. **Durées :** valider ou corriger le tableau 2.
7. **Rétractation :** quelle règle, quand l'accès s'ouvre tout de suite ?
8. **Pause et paiement en trois fois :** les échéances reculent. Une pause courte ou répétée recule de sa durée exacte. Est-ce valable ?
9. **Contestation :** peut-on garder ou fermer l'accès ? Quelles preuves envoyer sans rien dire de la santé ?
10. **Québec :** quelles obligations en plus ?

## 8. Ce que nous attendons de vous

- [ ] Réponses aux dix questions ci-dessus.
- [ ] Durées du tableau 2.
- [ ] Oui ou non pour l'enregistrement du son (partie 6).
- [ ] Relecture dans l'application : confidentialité, conditions de vente, mentions légales, textes d'accord. Un compte « relecteur juridique » suffit.
- [ ] Contrats à signer avec chaque service du tableau 5.
- [ ] Relecture de la marche à suivre en cas de fuite de données ([incident.md](incident.md)) : qui prévenir, en combien de temps.
- [ ] Resend garde les e-mails aux États-Unis : base du transfert, contrat, et mention dans la confidentialité. Recevoir un e-mail de ce site suffit-il à révéler une grossesse ?
- [ ] Une sauvegarde restaurée ramène un carnet ou un accord retirés entre-temps. Que faire, et qui prévenir ?
