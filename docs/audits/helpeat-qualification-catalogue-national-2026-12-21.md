# Helpeat · Qualification du catalogue national

Cette qualification reprend l’architecture et le moteur E validés. Elle mesure le candidat sur PostgreSQL et Deno locaux à partir de 121 profils archivés. Les établissements et les changements de menus et de notes sont synthétiques. La PWA conserve sa révision de référence. [Rapport baeaabb](https://github.com/ngpcao-spec/home-reviews-demo/blob/baeaabb80b30348c52561df58f29511783a7eb96/docs/audits/helpeat-catalogue-national-2026-12-21.md) · [Serveur 3144ede](https://github.com/ngpcao-spec/home-reviews-demo/commit/3144edec63fe2d35c0f11dac607795d373917ab5) · [PWA ddfce07](https://github.com/ngpcao-spec/helpeat/commit/ddfce078d741f94566a368d97a335fcd8f17d3bf) · [Correctif de qualification dcfee5c](https://github.com/ngpcao-spec/home-reviews-demo/commit/dcfee5ca3cf90e2d92a03d28bf98a79264d8762f)

## Capacité de préparation

Le consommateur normal a exécuté 4 000 compilations complètes de modifications, en 501 lots non vides. Les écritures et les prises de bail passent par les fonctions SQL habituelles. Les modifications portent sur les vrais profils de tailles de menus, avec des variantes synthétiques de recettes et de notes. Le menu médian du jeu de départ comporte 13 lignes, le P95 62 et le maximum 100. Les preuves culinaires et les classements ont été recompilés pour toutes les fiches de ce scénario.

| Phase | Capture, s | Fiches compilées | Lots traités | Préparation, s | Bascule, s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Construction initiale | 30,58 | 5 000 | 625 | 133,36 | 0,16 |
| Préparation anticipée | 22,14 | 3 500 | 438 | 122,30 | — |
| Capture finale | 4,34 | 500 | 63 | 17,42 | 0,27 |

Au gel des sources, 3 500 fiches anticipées ont été reprises et 1 000 autres sont restées inchangées. La capture et la préparation de clôture, bascule comprise, ont demandé 22,03 s sur ce banc. Le P95 CPU local des lots avec modifications est de 265 ms. Le test a simulé une interruption en faisant expirer un bail. Le lot a été repris et son ancien bail a été refusé. Chaque publication a basculé à minuit simulé avec un UUID commun à FR et VI. La continuation sur le premier UUID a conservé l’ordre et le prompt.

Un jour semblable représente 503 appels du consommateur, y compris les deux lectures de fin de file. À 30 jours identiques, cela correspondrait à 15 090 invocations Edge avant reprises et sondes. La capture anticipée et la clôture ont porté sur 203,7 Mio d’entrées JSON du banc. La facturation éventuelle du trafic exige une mesure du trajet hébergé.

L’essai utilise Deno et TCP PostgreSQL sur la même machine. Les 501 lots mesurent le coût de compilation et de stockage. Ils restent distincts des invocations HTTP facturées et de la latence du runtime Edge hébergé. Après les deux publications, la base de test occupe 406,6 Mio. Cette allocation exclut une copie des tables source et doit être requalifiée sur le projet cible. [Banc des compilations et des lectures](../../scripts/qualify-helpeat-outing-national.mjs)

## Origine des fichiers temporaires

Le banc de référence a été rejoué à 20 000 établissements avec le journal des fichiers temporaires et un nom de connexion distinct par phase. PostgreSQL 17.12 a produit 14,62 Gio en 1 713 fichiers, à rapprocher des 14,57 Gio du premier banc. La somme des fichiers journalisés correspond au compteur de la base du nouvel essai. Les octets représentent la taille des fichiers intermédiaires, indépendamment de leur passage dans le cache du système d’exploitation. [Journal PostgreSQL des fichiers temporaires](https://www.postgresql.org/docs/current/runtime-config-logging.html#GUC-LOG-TEMP-FILES)

| Phase | Gio temporaires | Part | Fichiers |
| --- | ---: | ---: | ---: |
| Capture | 10,94 | 74,8 % | 1 348 |
| Compilation et écriture des résultats du banc | 3,68 | 25,2 % | 365 |
| Consolidation | 0 | 0 % | 0 |
| Recherche | 0 | 0 % | 0 |
| Nettoyage borné, quatre passages | 0 | 0 % | 0 |

Les écritures de capture proviennent surtout de la matérialisation de gros tableaux JSON lors du contrôle de l’ordre, de la vérification des empreintes et de l’écriture du manifeste. Une partie provient également du peuplement des établissements synthétiques. Les écritures de compilation proviennent de l’insertion des résultats précompilés par lots de 80 dans le banc historique. Le consommateur normal travaille par lots de huit avec un budget d’octets à l’entrée.

Cette attribution couvre les requêtes du banc local. La lecture des métadonnées nationales, des rapports et des preuves V14 dans le schéma HOME Reviews complet doit être mesurée séparément dans l’isolat.

Le candidat segmente maintenant les écritures de capture à 1 500 000 octets par défaut. La lecture du curseur et la transaction source demeurent communes aux segments. Une fiche à elle seule supérieure à ce budget garde son contenu entier. L’encodage JSON d’origine, les empreintes, l’ordre des établissements et les contrôles d’exhaustivité restent vérifiés.

Sur le banc apparié à 1 000 établissements, la phase de capture passe de **511,4 à 66,7 Mio** temporaires, une baisse de **87,0 %**. Les huit fichiers résiduels sont attribués au peuplement des établissements de test. Le journal de la fonction de capture passe à zéro fichier temporaire dans cette paire. La capture initiale à 1 000 établissements passe de 7,73 à 8,97 s, avec davantage de petits appels SQL. Les écritures du banc en lots de 80 restent à 180,0 Mio. Le comparatif JSON conserve les durées de chaque étape et permet de distinguer les deux effets. [Banc instrumenté](../../scripts/benchmark-helpeat-outing-national.mjs) · [Adaptateur de capture](../../scripts/helpeat-outing-national-source.mjs)

La comparaison isole 444,7 Mio liés aux requêtes de capture du banc à 1 000 fiches. La compilation complète sur le jeu de 5 000 établissements, avec le consommateur normal, a journalisé 0,0 Mio temporaires pour la compilation et 0,0 Mio pour la capture. Les chiffres du banc en lots de 80 ne servent pas à estimer ces deux valeurs.

L’effet du découpage porte sur les fichiers temporaires. Le WAL initial de la paire reste autour de 74,9 Mio. Le volume d’entrées/sorties en production demande une mesure hébergée sur un bloc de données et des imports comparables.

## Imports, instantanés et VACUUM

Le test de l’adaptateur a validé un import commis entre deux pages. La première capture conserve la version initiale. La suivante voit uniquement la fiche modifiée et réutilise ses preuves. Un changement limité à un horodatage entraîne zéro reconstruction. Le budget de capture borne également chaque requête source et l’attente inactive de sa transaction.

Trois écritures concurrentes sur la table de test ont modifié 4 500 lignes sur 10 000. La médiane des écritures était de 9,4 ms sans instantané et de 6,7 ms avec l’instantané ouvert. Toutes ont validé leurs transactions. Ce petit essai vérifie la coexistence des écritures avec une capture, et la latence d’un import HOME Reviews complet reste à mesurer.

VACUUM a confirmé que l’instantané ouvert empêchait encore de retirer 4 500 anciennes versions. Le premier passage de l’autovacuum les a conservées. Le passage suivant a ramené le compteur à zéro après fermeture de l’instantané. La fréquence réelle d’autovacuum dépendra du projet cible. Préparer les gros volumes en avance réduit le temps d’occupation de l’instantané de clôture.

[Scénario d’instantané et de VACUUM](../../scripts/test-helpeat-outing-capture-mvcc.mjs) · [Règles de visibilité et nettoyage PostgreSQL](https://www.postgresql.org/docs/current/routine-vacuuming.html)

## Concurrence en zone dense

Le catalogue de 5 000 établissements contient 900 adresses synthétiques dans une zone de Hồ Chí Minh. Deux demandes sont évaluées avec le même catalogue publié. La préparation du prompt, la sélection et les contrôles de disponibilité sont compris. Les vagues sont lancées successivement et le serveur utilise jusqu’à 16 connexions PostgreSQL. Les nombres de candidats, l’ordre et le contenu du prompt sont contrôlés contre la première lecture de chaque scénario.

| Demande | Simultanées | Échantillons | Médiane, ms | P95, ms | Maximum, ms | Pic RSS, Mio | Échecs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Découverte sans souhait | 1 | 30 | 511 | 560 | 575 | 445,2 | 0/30 (0,0 %) |
| Découverte sans souhait | 10 | 30 | 3 976 | 4 400 | 4 400 | 524,9 | 0/30 (0,0 %) |
| Découverte sans souhait | 25 | 75 | 10 383 | 10 474 | 10 474 | 742,9 | 0/75 (0,0 %) |
| Découverte sans souhait | 50 | 150 | 18 962 | 20 525 | 20 532 | 1 171,2 | 0/150 (0,0 %) |
| Nhà hàng ấm cúng | 1 | 30 | 1 240 | 1 588 | 1 675 | 1 309,1 | 0/30 (0,0 %) |
| Nhà hàng ấm cúng | 10 | 30 | 9 870 | 10 084 | 10 085 | 1 056,8 | 0/30 (0,0 %) |
| Nhà hàng ấm cúng | 25 | 75 | 22 902 | 26 305 | 26 326 | 2 293,3 | 0/75 (0,0 %) |
| Nhà hàng ấm cúng | 50 | 150 | 43 456 | 48 898 | 48 918 | 3 089,4 | 0/150 (0,0 %) |

Le RSS est le pic échantillonné du processus Deno partagé, dont le tas peut encore contenir des objets des vagues précédentes. Les temps incluent l’attente d’une connexion PostgreSQL sur ce banc. Les délais de la passerelle, l’authentification et le réseau Supabase sont hors du périmètre mesuré.

Le parcours d’ambiance transfère 8,4 Mio en médiane, contre 2,6 Mio pour la découverte. Il dépasse une seconde dès la lecture séquentielle. Les deux scénarios dépassent l’objectif sous concurrence. Dans l’isolat, décomposer le temps de transfert, de sélection et d’attente des connexions avant de décider si un index plus léger peut conserver exactement les candidats et les preuves du moteur E. Les temps SQL et les volumes individuels figurent dans le JSON.

Les 570 lectures ont terminé avec le même classement et le même prompt que la lecture de référence de leur scénario.

## Exécution autonome

Conteneuriser le client Node 24 existant dans un **Cloud Run Job** déclenché par Cloud Scheduler. Le job de préparation anticipée examine les composants déjà prêts et compile les changements connus. Le job de clôture démarre avec quelques minutes d’avance, se cale sur l’heure du serveur source et n’ouvre l’instantané qu’à **23 h 46 au Vietnam**. La bascule du catalogue reste indépendante à **00 h 00**, dans la transaction PostgreSQL prévue par le candidat. Les horaires UTC sont 16 h 46 et 17 h 00. [Planifier un job Cloud Run](https://cloud.google.com/run/docs/execute/jobs-on-schedule)

- **Capacité.** Utiliser le nombre de fiches encore à compiler et le débit prudent observé dans l’isolat. Ajouter le P95 de capture et de consolidation, deux minutes pour un bail expiré et une marge de reprise. Si ce total ne tient pas avant minuit, avancer la prochaine préparation anticipée. Pour la clôture en cours, remonter l’alerte et laisser le pointeur sur la dernière publication complète en cas d’échec.
- **Reprise.** Retrouver l’UUID de travail en PostgreSQL et reprendre la préparation de cet UUID. L’expiration des baux permet de réattribuer uniquement les fiches inachevées. Une reprise de capture utilise un nouvel instantané, dans la fenêtre autorisée. Les déclenchements doublés par le planificateur doivent converger vers le même travail ou constater une capture déjà scellée. [Livraison et déduplication de Cloud Scheduler](https://cloud.google.com/scheduler/docs/overview)
- **Identifiants.** Utiliser une identité de service dédiée et des droits distincts pour lire la source et écrire la projection. Monter les connexions et le jeton du worker depuis le gestionnaire de secrets. Utiliser des connexions de session chiffrées pour la capture et son curseur. Conserver les identifiants de publication et les mesures de lots dans les journaux.
- **Signalement.** Suivre les comptes de fiches en attente, terminées et reprises, la durée des phases et l’ancienneté de l’UUID actif. Alerter en cas de capture manquée, de saturation, de préparation incomplète ou de publication non basculée. Le contrôle de minuit s’appuie sur l’événement PostgreSQL existant.

| Exécution | Coût indicatif et usage |
| --- | --- |
| Cloud Run Jobs et Cloud Scheduler | 20 min/jour à 1 vCPU et 0,5 Gio représentent 36 000 vCPU-s et 18 000 Gio-s sur 30 jours. Au tarif de référence affiché pour l’Iowa, environ 0,68 USD de calcul avant franchise, hors trafic, images et journaux. La franchise de calcul vaut jusqu’à 240 000 vCPU-s et 450 000 Gio-s au tarif de référence. Jusqu’à trois tâches Scheduler sont incluses par compte, puis 0,10 USD par tâche et par mois. Le budget et les tarifs de la région retenue restent à confirmer. |
| GitHub Actions | 20 min/jour représentent environ 600 minutes Linux par mois pour ce seul travail. Coût nul avec un runner standard public ou dans la franchise du compte privé. Adapté à une préparation anticipée ou à un déclenchement de secours. Les événements programmés peuvent être retardés ou abandonnés et dépendent de la branche par défaut. |
| Supabase Cron et Edge seuls | Solution à étudier si le client de capture directe est adapté à un service hébergé. Les limites CPU et de durée Edge et la continuité de l’instantané doivent être vérifiées. Le client actuel peut rester tel quel avec le job conteneurisé. |

Tarifs et limites consultés le 21 décembre 2026. [Cloud Run](https://cloud.google.com/run/pricing) · [Cloud Scheduler](https://cloud.google.com/scheduler/pricing) · [Facturation GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [Planification GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [Limites Supabase Edge](https://supabase.com/docs/guides/functions/limits)

## Recette Supabase isolée

L’organisation Free connectée héberge déjà deux projets actifs, soit son quota. L’autre organisation connectée est en Pro et aucun de ses projets existants n’est dédié à Helpeat. Le banc national à 20 000 établissements dépasse le budget de 500 Mo d’un projet Free. Le banc de 5 000 établissements laisse environ 74 Mo sous ce plafond, avant de compter une copie des données sources et les différences de configuration. L’accès, la latence réseau et les limites Edge d’un isolat Supabase restent à mesurer.

| Option | Estimation et portée |
| --- | --- |
| Projet Free sur un compte disposant d’un emplacement | 0 USD sous les quotas. Qualifie un échantillon représentatif dans 500 Mo de base, 5 Go de trafic non mis en cache et 500 000 invocations mensuelles. Les 4 000 modifications à pleine charge demandent une mesure séparée. |
| Projet Micro autonome dans l’organisation Pro | 0,01344 USD/h. Environ **0,97 USD pour 72 h** de calcul brut, avant éventuels crédits, stockage supplémentaire et trafic facturable. Couvre deux bascules successives dans un projet séparé des applications en production. |
| Branche de prévisualisation sur un parent Pro | Même tarif Micro de départ, plus la consommation. Utile si un parent de qualification existe. La production HOME Reviews est sur Free, dont l’offre exclut les branches. |

Les tarifs portent sur un environnement de qualification additionnel. Les heures de calcul Pro sont facturées indépendamment du plafond de dépenses. La suppression du projet de test arrêterait son calcul facturable lors d’une recette autorisée. [Offres Supabase](https://supabase.com/pricing) · [Facturation et quotas](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Calcul tarifé à l’heure](https://supabase.com/docs/guides/platform/manage-your-usage/compute) · [Facturation des branches](https://supabase.com/docs/guides/platform/manage-your-usage/branching)

Dans l’isolat autorisé, installer uniquement le schéma de qualification et le worker, puis mesurer le transport réel entre Edge et PostgreSQL. Faire passer deux publications successives, dont une avec anticipation et une reprise de bail. Rejouer les deux recherches denses à 1, 10, 25 et 50 connexions. Comparer les résultats à la référence E et surveiller le CPU Edge, la mémoire, les temps de réponse, les entrées-sorties et les coûts facturés. Contrôler le maintien du dernier catalogue après une clôture manquée. Les commandes et la sonde sans Terra figurent dans le rapport précédent.

## Vérifications et état

- **OK**. Compilations complètes par Deno, capture découpée et phase SQL attribuée par journal, y compris le maintien des chiffres décimaux dans le JSON.
- **OK**. Deux publications simulées, réutilisation des 3 500 fiches anticipées, ancien UUID conservé, baux et protections à la lecture vérifiés.
- **OK**. 153 tests ciblés Edge et SQL, dont le rejeu des 12 scénarios avec l’archive. 117 tests PWA sur ddfce07 et le contrôle statique Deno ont également réussi.
- **Non vérifié**. Gateway Supabase, réseau Edge vers PostgreSQL, CPU et mémoire par isolate, concurrence et coûts facturés sur l’hébergement cible.

Aucune opération de déploiement et aucun appel Terra. Toutes les écritures de test se trouvent dans un PostgreSQL local et la branche de qualification. [Résultats JSON](helpeat-qualification-catalogue-national-2026-12-21.json)

Toute mise en service publique reste soumise à la qualification hébergée et à la validation utilisateur.
