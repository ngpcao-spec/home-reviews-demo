# Helpeat · Recette hébergée du catalogue national

Candidat serveur [650e6ff](https://github.com/ngpcao-spec/home-reviews-demo/commit/650e6ff34673f19a98e3ba7463fa4598f80071b2) et [protocole 2a6b3b6](https://github.com/ngpcao-spec/home-reviews-demo/blob/2a6b3b62ed091953a5e35493d868439087d8f1aa/docs/audits/helpeat-edge-concurrence-2026-12-21.md). Les mesures proviennent de **Helpeat-Test**, sous PostgreSQL 17.12 à Singapour. L’instance Micro dispose de 1 Go de mémoire pour la base et de 2 Go de disque initial. Le client de charge s’exécutait depuis le poste local. La sonde Edge v1 a été empaquetée à partir du candidat. La PWA ddfce07 n’a fait l’objet d’aucun déploiement dans cette recette.

## Verdict en charge

**KO pour la concurrence sur Micro.** 1 998 recherches ont abouti sur 3 270. Les latences sont celles des réponses réussies. Le taux d’échec inclut toutes les tentatives.

| Établissements | Simultanées | Tentatives | Réussites | Échecs | Médiane Edge, s | P95 Edge, s | Max Edge, s | P95 client, s | P95 SQL, s |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 249 | 1 | 70 | 70 | 0,0 % | 0,37 | 0,63 | 1,18 | 0,77 | 0,09 |
| 249 | 10 | 120 | 110 | 8,3 % | 1,14 | 1,40 | 1,54 | 1,56 | 0,56 |
| 249 | 25 | 300 | 300 | 0,0 % | 2,36 | 7,38 | 7,84 | 7,63 | 1,70 |
| 249 | 50 | 600 | 600 | 0,0 % | 3,58 | 7,20 | 7,88 | 7,32 | 1,46 |
| 1 000 | 1 | 70 | 69 | 1,4 % | 0,54 | 0,82 | 1,78 | 1,03 | 0,19 |
| 1 000 | 10 | 120 | 120 | 0,0 % | 2,74 | 7,89 | 8,09 | 8,14 | 5,26 |
| 1 000 | 25 | 300 | 175 | 41,7 % | 5,26 | 21,83 | 24,75 | 21,98 | 7,26 |
| 1 000 | 50 | 600 | 381 | 36,5 % | 7,92 | 44,48 | 46,80 | 44,72 | 6,11 |
| 5 000 | 1 | 70 | 70 | 0,0 % | 1,31 | 2,38 | 6,34 | 2,50 | 1,17 |
| 5 000 | 10 | 120 | 20 | 83,3 % | 5,62 | 12,21 | 14,61 | 12,32 | 3,97 |
| 5 000 | 25 | 300 | 31 | 89,7 % | 17,73 | 39,07 | 39,15 | 39,26 | 5,48 |
| 5 000 | 50 | 600 | 52 | 91,3 % | 35,13 | 42,80 | 46,44 | 43,09 | 6,93 |

Chaque volume a reçu deux demandes en vietnamien à Hồ Chí Minh, une sans critère et une sur un cadre chaleureux. Les ensembles denses contenaient 45, 180 et 900 établissements. Les vagues à 1, 10, 25 et 50 ont été menées au repos et pendant la préparation d’une prépublication. Le chevauchement est estimé via les horodatages Edge. La construction du prompt a été exécutée pour vérifier son empreinte et la stabilité des candidats entre réponses réussies d’un même scénario. Aucun fournisseur IA n’a été appelé.

| Établissements | Fiches préparées dans la matrice | Recherches réussies chevauchant une préparation | Données de catalogue mesurées | Pic de tas JS déclaré |
| ---: | ---: | ---: | ---: | ---: |
| 249 | 224 | 520 | 1,16 Go | 42,7 Mo |
| 1 000 | 216 | 344 | 1,25 Go | 44,4 Mo |
| 5 000 | 200 | 57 | 0,76 Go | 50,8 Mo |

Le temps SQL du lecteur couvre l’index et l’hydratation des fiches. Le temps RPC comporte aussi la file et le transfert. Les timings de copie du corps HTTP, de désérialisation JSON, de présélection et de construction du prompt figurent dans le JSON, avec la taille du tas JavaScript. Le runtime a renvoyé zéro pour le RSS et le temps CPU sur toutes les mesures. Ces deux compteurs sont donc indisponibles. Les dépassements CPU signalés dans les journaux restent vérifiables. L’attente du pool PostgREST n’a pas de mesure par requête dans cet isolat.

## Origine des échecs

Le jeu de 249 a renvoyé dix HTTP 546 dans une vague d’ambiance à dix recherches. Les journaux montrent un dépassement du temps CPU. À 1 000, les journaux attribuent 312 dépassements SQL à l’index, 17 aux fiches détaillées et un à la prise d’un lot. À 5 000, 897 annulations concernent l’index, quatre les fiches et trois la finalisation de lots. Le délai SQL configuré pour PostgREST est resté à huit secondes.

Le HTTP 546 identifie une limite de ressources Edge. Les HTTP 503 de la sonde liés aux lectures SQL ont été confirmés dans les journaux PostgreSQL. La mise en file PostgREST et la sérialisation s’ajoutent au SQL mesuré dans les RPC. La prochaine comparaison doit éprouver l’index régional compact et la mutualisation des lectures publiques avec les mêmes candidats et preuves. [Limites Edge](https://supabase.com/docs/guides/functions/limits) · [Codes HTTP Edge](https://supabase.com/docs/guides/functions/status-codes)

## Publications nocturnes et reprise

**22 décembre, 00 h 00 au Vietnam — OK.** Les quatre jobs dédiés ont réussi. La capture a démarré à 23 h 46, s’est achevée en 940 ms et a capturé les 5 000 fiches attendues. Les vérifications temporelles retrouvent la publication précédente avant la clôture puis avant minuit. La nouvelle version était prête à 23 h 55 et sa bascule a été enregistrée une seule fois, à **00 h 00 min 00,132 s**.

Les 5 000 fiches de la nouvelle version comprennent 4 768 fiches reprises de la version précédente, 224 fiches préparées en avance et huit fiches compilées après la clôture. La compilation de ces huit fiches a pris 94,8 ms au total. Leurs menus et preuves ont été réutilisés et leurs notes actualisées.

Le catalogue comporte 5 000 fiches complètes dans les deux langues. Les lectures FR et VI à Nha Trang ont renvoyé le même identifiant de publication et les mêmes 820 établissements. L’ancien identifiant est resté lisible dans les deux langues et a conservé l’exclusion testée par Place ID.

**23 décembre, 00 h 00 au Vietnam — OK.** Les quatre jobs ont réussi. La capture de 23 h 46 a sélectionné les 5 000 fiches attendues en **1,630 s**. Les contrôles temporels retrouvent la publication précédente avant la clôture et juste avant la bascule. Le catalogue complet était prêt à 23 h 55. Le journal compte une seule bascule, à **00 h 00 min 00,039 s**.

La seconde publication réutilise **4 992 fiches** et remplace **8 fiches** après mise à jour des notes. Edge a compilé ces huit fiches en 122,2 ms au total et a réutilisé leurs huit menus et leurs huit ensembles de preuves. La préparation du lot a répondu HTTP 200.

Les deux langues ont servi le même identifiant et les mêmes 820 établissements dans la zone de Nha Trang. Les 5 000 fiches possèdent les composants attendus dans les deux langues. L’identifiant de la première nuit reste lisible en FR et VI, avec l’exclusion testée par Place ID. [Observations et mesures JSON](helpeat-recette-hebergee-2026-12-21.json)

Un rejeu à horloge simulée dans PostgreSQL hébergé a conservé la dernière publication face à une capture incomplète. Sa transaction a été annulée. Le maintien du catalogue lors d’un échec naturel reste non vérifié, les deux bascules ordinaires ayant réussi.

Après deux minutes réelles, le bail initial a expiré. Sa tentative de finalisation a été refusée. Le worker Edge a repris la fiche et produit une seule version.

## Clôture de la recette hébergée

Les quatre jobs de cette recette ont été désactivés après archivage des deux observations. Les huit autres jobs du projet concordent avec le précontrôle. Le rôle de chargement temporaire ne permet plus de se connecter. Le jeton d’envoi propre à cette recette a été retiré de Vault et sa fonction Edge dédiée répond HTTP 410. Le secret d’environnement utilisé par les autres recettes reste disponible.

Helpeat-Test est actif à Singapour. Les données et l’identifiant publié le 23 décembre ont été vérifiés après la clôture. Cette intervention s’est terminée dans le créneau de recette autorisé, avec zéro appel IA et aucune nouvelle vague de charge.

## Coût et périmètre

Le calcul brut sur 27 heures est estimé à **0,36 USD** avant crédit. L’enveloppe conservatrice sur 72 heures reste **6,12 USD HT** si 35 Go et un palier Edge sont facturés. Le plafond autorisé est de 10 USD HT. Les réponses réussies instrumentées ont transféré **3,17 Go** entre PostgREST et Edge. La facture dépend des franchises et comprend aussi le trafic des réponses échouées ou des opérations auxiliaires. Le disque configuré reste dans la franchise Pro. [Calcul](https://supabase.com/docs/guides/platform/manage-your-usage/compute) · [Trafic](https://supabase.com/docs/guides/platform/manage-your-usage/egress) · [Invocations](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations)

Helpeat-Test est conservé. Aucun nouvel appel IA ni changement sur une application ou un Cron de production. Aucun autre projet Supabase ni service Cloud Run créé.

## Détail des vagues

| Établissements | État | Recherche | Simultanées | Échecs | P95 Edge, s | Chevauchements | Codes d’échec |
| ---: | --- | --- | ---: | ---: | ---: | ---: | --- |
| 249 | Au repos | Sans critère | 1 | 0 | 0,53 | 0 | — |
| 249 | Au repos | Sans critère | 10 | 0 | 1,27 | 0 | — |
| 249 | Au repos | Sans critère | 25 | 0 | 2,54 | 0 | — |
| 249 | Au repos | Sans critère | 50 | 0 | 3,58 | 0 | — |
| 249 | Au repos | Nhà hàng ấm cúng | 1 | 0 | 0,93 | 0 | — |
| 249 | Au repos | Nhà hàng ấm cúng | 10 | 10 | 1,41 | 0 | 546 × 10 |
| 249 | Au repos | Nhà hàng ấm cúng | 25 | 0 | 2,94 | 0 | — |
| 249 | Au repos | Nhà hàng ấm cúng | 50 | 0 | 6,08 | 0 | — |
| 249 | Préparation | Sans critère | 1 | 0 | 0,49 | 5 | — |
| 249 | Préparation | Sans critère | 10 | 0 | 0,86 | 30 | — |
| 249 | Préparation | Sans critère | 25 | 0 | 1,74 | 75 | — |
| 249 | Préparation | Sans critère | 50 | 0 | 3,33 | 150 | — |
| 249 | Préparation | Nhà hàng ấm cúng | 1 | 0 | 0,90 | 5 | — |
| 249 | Préparation | Nhà hàng ấm cúng | 10 | 0 | 1,46 | 30 | — |
| 249 | Préparation | Nhà hàng ấm cúng | 25 | 0 | 7,72 | 75 | — |
| 249 | Préparation | Nhà hàng ấm cúng | 50 | 0 | 7,71 | 150 | — |
| 1 000 | Au repos | Sans critère | 1 | 0 | 0,61 | 0 | — |
| 1 000 | Au repos | Sans critère | 10 | 0 | 1,10 | 0 | — |
| 1 000 | Au repos | Sans critère | 25 | 7 | 4,77 | 0 | 546 × 7 |
| 1 000 | Au repos | Sans critère | 50 | 8 | 7,84 | 0 | 546 × 8 |
| 1 000 | Au repos | Nhà hàng ấm cúng | 1 | 0 | 0,79 | 0 | — |
| 1 000 | Au repos | Nhà hàng ấm cúng | 10 | 0 | 8,03 | 0 | — |
| 1 000 | Au repos | Nhà hàng ấm cúng | 25 | 59 | 16,44 | 0 | 503 × 59 |
| 1 000 | Au repos | Nhà hàng ấm cúng | 50 | 100 | 46,67 | 0 | 503 × 100 |
| 1 000 | Préparation | Sans critère | 1 | 0 | 0,51 | 5 | — |
| 1 000 | Préparation | Sans critère | 10 | 0 | 5,25 | 30 | — |
| 1 000 | Préparation | Sans critère | 25 | 2 | 13,80 | 73 | 503 × 2 |
| 1 000 | Préparation | Sans critère | 50 | 18 | 17,78 | 132 | 503 × 18 |
| 1 000 | Préparation | Nhà hàng ấm cúng | 1 | 1 | 1,78 | 4 | 503 × 1 |
| 1 000 | Préparation | Nhà hàng ấm cúng | 10 | 0 | 6,82 | 30 | — |
| 1 000 | Préparation | Nhà hàng ấm cúng | 25 | 57 | 24,75 | 13 | 503 × 57 |
| 1 000 | Préparation | Nhà hàng ấm cúng | 50 | 93 | 45,18 | 57 | 503 × 92, 546 × 1 |
| 5 000 | Au repos | Sans critère | 1 | 0 | 0,94 | 0 | — |
| 5 000 | Au repos | Sans critère | 10 | 24 | 11,44 | 0 | 503 × 24 |
| 5 000 | Au repos | Sans critère | 25 | 55 | 19,28 | 0 | 503 × 55 |
| 5 000 | Au repos | Sans critère | 50 | 124 | 35,14 | 0 | 503 × 81, 546 × 43 |
| 5 000 | Au repos | Nhà hàng ấm cúng | 1 | 0 | 1,90 | 0 | — |
| 5 000 | Au repos | Nhà hàng ấm cúng | 10 | 29 | 14,61 | 0 | 503 × 29 |
| 5 000 | Au repos | Nhà hàng ấm cúng | 25 | 75 | — | 0 | 503 × 75 |
| 5 000 | Au repos | Nhà hàng ấm cúng | 50 | 150 | — | 0 | 503 × 150 |
| 5 000 | Préparation | Sans critère | 1 | 0 | 2,63 | 5 | — |
| 5 000 | Préparation | Sans critère | 10 | 17 | 12,21 | 11 | 503 × 17 |
| 5 000 | Préparation | Sans critère | 25 | 67 | 17,88 | 8 | 503 × 67 |
| 5 000 | Préparation | Sans critère | 50 | 125 | 43,38 | 25 | 503 × 125 |
| 5 000 | Préparation | Nhà hàng ấm cúng | 1 | 0 | 6,34 | 5 | — |
| 5 000 | Préparation | Nhà hàng ấm cúng | 10 | 30 | — | 0 | 503 × 30 |
| 5 000 | Préparation | Nhà hàng ấm cúng | 25 | 72 | 39,15 | 3 | 503 × 72 |
| 5 000 | Préparation | Nhà hàng ấm cúng | 50 | 149 | 40,16 | 0 | 503 × 149 |

[Mesures structurées et contrôles](helpeat-recette-hebergee-2026-12-21.json)
