# Helpeat · Catalogue national quotidien

Le catalogue national reprend le lecteur préparé et la présélection E validés dans le rapport précédent. La PWA transmet déjà l’UUID de publication initial lors de « Tìm quán khác ». [Rapport de référence](https://github.com/ngpcao-spec/home-reviews-demo/blob/3538b380f117c44f7e2640fc6b4bdad8bdba9459/docs/audits/helpeat-catalogue-restaurants-quotidien-2026-12-21.md) · [Serveur f38d5f7](https://github.com/ngpcao-spec/home-reviews-demo/commit/f38d5f760980cdc3b17c92804890d92aa199ec2d) · [Candidat 3144ede](https://github.com/ngpcao-spec/home-reviews-demo/commit/3144edec63fe2d35c0f11dac607795d373917ab5) · [PWA ddfce07](https://github.com/ngpcao-spec/helpeat/commit/ddfce078d741f94566a368d97a335fcd8f17d3bf)

## Préparation et clôture

1. L’adaptateur prend un instantané stable du catalogue commun publié et de ses preuves V14. Un curseur lit les établissements par pages ordonnées dans une transaction **REPEATABLE READ, READ ONLY**. Une connexion séparée écrit les pages dans les tables privées de Helpeat. La transaction source se termine avant la compilation. Une importation peut valider ses écritures pendant la capture. Ces écritures deviennent visibles à la capture suivante. [Isolation des transactions PostgreSQL](https://www.postgresql.org/docs/current/transaction-iso.html)
2. Les témoins de versions incluent l’identité, la ligne projetée, la portée, la publication V14, les associations et les preuves. Ils indiquent quelles fiches sources relire. Le contenu de la fiche relue détermine ensuite son empreinte SHA-256 canonique. Un horodatage administratif peut déclencher une relecture, suivie d’une réutilisation intégrale de la fiche. Les dates des observations et des rapports font partie du contenu.
3. Le manifeste vérifie la continuité de l’ordre, le nombre de sites et l’identité de l’instantané. Les suppressions sont déduites des intervalles couverts par les pages. Une capture incomplète reste hors publication. Les préparations anticipées peuvent fournir des composants à la publication définitive.
4. Les lots sont réclamés avec `SKIP LOCKED` et un bail de deux minutes. Leur nombre de fiches et leur volume sont réglables. Par défaut, le client exécute les lots en série. Il réduit sa taille de lot lorsque la compilation dépasse 750 ms ou que le tas signalé dépasse 160 Mio. Une interruption est reprenable après expiration du bail, avec trois attributions au maximum. Augmenter la concurrence demande une mesure de la marge du projet cible. [Limites d’exécution Supabase Edge](https://supabase.com/docs/guides/functions/limits)
5. La clôture ordinaire reste entre **23 h 46 min 00 s et 23 h 46 min 59 s**, heure du Vietnam. Le début exact de la lecture et son snapshot identifient la clôture. Une préparation anticipée facultative peut traiter en avance les composants lourds dans un manifeste provisoire. À la clôture, le client reprend les composants encore compatibles.

La capture fait une lecture nationale des métadonnées. Elle vérifie les publications de nettoyage de menus actives et compare les preuves V14 par portée et publication. La durée de ces contrôles sur la vraie base et la disponibilité de la projection commune à l’heure fixe font partie de la recette hébergée. Une projection non réconciliée entraîne le maintien de la dernière publication valide.

## Réutilisation et stockage

L’identité, le menu, les images, la note, les rapports et les preuves sont stockés par empreinte de contenu. Une photo modifiée réutilise les menus et leurs preuves ainsi que les deux préparations de classement. Une nouvelle note ou un rapport différent peut demander une nouvelle préparation du classement en réutilisant les preuves culinaires. Chaque lexique de menu partagé utilise les mêmes lignes d’index.

Les liens entre établissements et versions sont des intervalles de génération. Une journée sans changement réutilise les liens et composants. À minuit au Vietnam, soit 17 h UTC la veille du jour de service, la transaction ferme les intervalles modifiés et bascule le pointeur national en une opération. Le nouvel UUID couvre les deux langues. Une session ouverte conserve son ancien UUID pendant 24 h après son remplacement. Une tentative incomplète est inscrite dans la table d’événements et signalée par un journal PostgreSQL. Le dernier pointeur valide reste actif.

Le nettoyage limite le nombre d’intervalles, de versions et de composants retirés à chaque passage. Les références protègent les composants utilisés. La publication active, la précédente et les générations requises par les sessions restent disponibles.

## Lecture géographique et équivalence E

La recherche GPS prend une enveloppe indexée qui couvre la distance maximale actuelle et l’arrondi à 20 km. E applique la distance exacte et ses paliers existants de 5, 10 et 20 km. L’enveloppe traverse les limites administratives et traite aussi le passage à l’antiméridien. La recherche par zone interroge les phrases normalisées utilisées par E dans les zones et l’adresse. [Opérateurs géométriques PostgreSQL](https://www.postgresql.org/docs/17/functions-geometry.html)

Le lecteur extrait du lexique national les entrées utiles à la demande. Il conserve notamment les homographes vietnamiens dont un autre sens est documenté dans une autre ville. Les termes conservent l’ordre de comparaison du catalogue de référence. Les listes de plats et les rapports détaillés sont chargés pour au plus 20 candidats.

Les désactivations, suppressions, retraits d’accès et invalidations explicites sont évalués sur le chemin de lecture. Pour un plat invalidé, les libellés associés au même identifiant V14 sont masqués. Une liaison ancienne insuffisante entraîne le retrait prudent de la fiche. La lecture détaillée et le contrôle qui précède une réponse, y compris du cache, réévaluent les protections. Le cache utilise l’UUID de publication et le témoin de disponibilité des fiches retenues. Une modification ordinaire entre dans la publication suivante.

## Dimensionnement et qualification

Les résultats proviennent de PostgreSQL 17.12 et de Node sur une seule machine. Les 121 profils de menus et de rapports archivés sont répartis sur des positions et des identifiants synthétiques dans 20 villes. Nha Trang conserve 74 établissements de proximité. Un import final ajoute 20 % d’établissements avant la mesure des lectures. Les durées détaillées, les échantillons, les volumes et les compteurs sont publiés avec le banc. [Mesures JSON](helpeat-catalogue-national-2026-12-21.json) · [Banc SQL et Node](../../scripts/benchmark-helpeat-outing-national.mjs) · [Test natif de la capture](../../scripts/test-helpeat-outing-national-capture.mjs)

Le banc exécute réellement la capture des pages, les écritures SQL de préparation, les publications et les lectures. Pour la majorité des fiches, il réutilise les 121 modèles de compilation. Les changements de menu du scénario à 20 % passent par la compilation JavaScript. Un lot échantillon de huit fiches au plus par étape passe par le consommateur normal, avec acquisition et restitution du bail. Cette simulation mesure la mise à l’échelle du stockage et des opérations SQL. La diversité d’un catalogue réel peut augmenter la taille et le coût de préparation.

### Préparation, en secondes

Les durées additionnent capture, préparation et consolidation. L’import ajoute des restaurants à hauteur de 20 % du volume initial.

| Volume initial | Construction initiale | Aucun changement | 1 % modifiés | 5 % modifiés | 20 % modifiés | Import massif |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 250 | 7,71 | 0,06 | 0,16 | 0,42 | 2,87 | 1,51 |
| 1 000 | 22,07 | 0,38 | 0,72 | 2,05 | 8,64 | 4,25 |
| 5 000 | 125,96 | 0,73 | 2,24 | 9,40 | 56,33 | 26,14 |
| 10 000 | 188,59 | 1,00 | 2,48 | 8,11 | 69,71 | 60,79 |
| 20 000 | 449,95 | 4,29 | 6,15 | 20,40 | 128,38 | 73,74 |

À 20 000 restaurants, la capture et la préparation contribuent respectivement pour 247,53 s et 201,49 s lors de la construction initiale. Le basculement ajoute 0,92 s. Sans changement, la compilation est vide, les 20 000 fiches restent réutilisées et l’allocation des tables augmente de 48 Kio. Une mise à jour de 1 % reprend 19 800 fiches et traite 200 fiches. Les nombres précis figurent pour chaque phase dans le JSON.

Le test natif de capture a validé une modification source entre deux pages. L’instantané initial est resté identique et la capture suivante a repris exactement la fiche modifiée. Une écriture limitée à l’horodatage a produit zéro reconstruction. Le banc à chaque taille vérifie aussi la reprise d’un bail expiré, le refus d’une écriture depuis l’ancien bail et le maintien de l’UUID précédent lorsqu’une publication est incomplète à minuit simulé.

### Lecture locale hors IA, en millisecondes

La colonne Nha Trang indique les médianes extrêmes des quatre scénarios GPS. La lecture comprend le contrôle final de disponibilité, la présélection E et la préparation du prompt. La colonne SQL dense additionne les opérations d’indexation et de détail. Le transport sur boucle locale utilise un adaptateur RPC dans le processus Node. La latence Edge vers Supabase hébergé et le cache réseau restent à mesurer.

| Volume lors de la lecture | Nha Trang GPS, plage des médianes | Hồ Chí Minh dense, médiane totale | Hồ Chí Minh dense, médiane SQL | 10 lectures concurrentes, médiane totale |
| ---: | ---: | ---: | ---: | ---: |
| 300 | 243–334 | 96 | 22 | 1 768 |
| 1 200 | 211–287 | 182 | 47 | 1 729 |
| 6 000 | 219–547 | 679 | 188 | 1 888 |
| 12 000 | 189–431 | 1 013 | 254 | 1 915 |
| 24 000 | 139–833 | 787 | 232 | 1 715 |

Les quatre premiers volumes utilisent l’index régional complet. Le dernier intègre la découverte allégée pour les recherches sans souhait. Les essais urbains couvrent une population locale croissante. À 24 000 établissements, une lecture sans souhait à Hồ Chí Minh a transféré 3,8 Mio en médiane, et les médianes GPS à Nha Trang s’échelonnent de 139 à 833 ms. Le maximum de l’ensemble des lectures en séquence à cette taille est de 908 ms.

Le test concurrent tient ouvertes trois écritures dans la file source pendant dix recherches. Toutes gardent l’UUID actif et passent les protections. À la dernière taille, le maximum de lecture locale atteint 2,26 s et le maximum SQL cumulé de l’index et des fiches atteint 741 ms. Le budget d’une seconde doit être qualifié séparément sous concurrence et en zone dense sur l’infrastructure cible.

### Stockage et coût du catalogue

| Volume initial | Tables après construction, Mio | Tables après import de 20 %, Mio | WAL initial, Mio | WAL sans changement, Kio |
| ---: | ---: | ---: | ---: | ---: |
| 250 | 22,1 | 31,3 | 24,5 | 2,3 |
| 1 000 | 67,2 | 88,5 | 73,8 | 3,3 |
| 5 000 | 307,1 | 256,1 | 402,7 | 62,2 |
| 10 000 | 590,2 | 811,3 | 775,5 | 13,8 |
| 20 000 | 1 219,4 | 1 554,8 | 1 980,5 | 1 397,7 |

Les tables du candidat occupent 1 554,8 Mio après la série de modifications et l’import final. Cette allocation inclut l’espace du journal de préparation réutilisable par PostgreSQL. Le WAL par étape est mesuré sur la grappe locale. Les compteurs du dernier banc totalisent 413 087 blocs lus et 14 919,5 Mio temporaires, toutes phases et requêtes de l’essai incluses. Ces chiffres n’attribuent ni les lectures physiques ni les écritures temporaires à une requête donnée. Ils justifient une mesure par phase avant de choisir la fenêtre et la concurrence de production.

Les lots exécutés par le consommateur normal ont atteint 406 ms de CPU Node par échantillon de huit fiches au maximum. Les instantanés RSS du processus du banc atteignent 459,2 Mio. Ce processus contient également les modèles et les connexions du test. La mémoire du worker Edge, la charge Supabase et le coût facturable de préparation quotidienne restent à mesurer dans l’isolat. Le coût IA constaté est de 0 USD.

Pour chiffrer la préparation quotidienne, relever ensemble le nombre d’invocations, le temps CPU, le volume sortant et la croissance des tables sur des publications consécutives. Avec la largeur nominale de huit, 4 000 modifications demandent au moins 500 invocations de préparation. Le budget par lot, les reprises et l’interrogation de fin de file peuvent ajouter des invocations. Une publication sans changement comporte zéro lot de compilation.

### Contrôles

| Statut | Vérification |
| --- | --- |
| OK | 279 tests Edge et SQL, dont les 276 de référence. Contrôle Deno du lecteur public et du worker. |
| OK | 117 tests PWA sur ddfce07. La carte et la continuation avec le même UUID utilisent le parcours existant. |
| OK | 12 scénarios archivés FR et VI. Candidats, ordre, références de plats et prompt Terra identiques. Résultats publics identiques pour une même réponse simulée. |
| OK | Publications successives, FR et VI sous le même UUID, reprise après interruption, échec à minuit et réutilisation intégrale le jour sans changement. |
| OK | Protections d’accès, masque des plats invalidés, cache soumis au contrôle courant et conservation des exclusions lors d’une continuation de recherche. |
| Non vérifié | Runtime Edge hébergé, latence vers Supabase, CPU et I/O Supabase, coût facturé, volumétrie réelle et bascule Cron naturelle dans un projet de qualification. |

Les mesures à ces cinq tailles servent au dimensionnement. La limite d’exécution du lecteur reste celle du moteur E, à 20 candidats. Le débit de préparation dépend des publications et des composants réellement modifiés. Un premier chargement ou un import exceptionnel doit être préparé en avance, puis consolidé à la clôture.

## Recette hébergée isolée

L’inventaire des deux connexions Supabase n’a trouvé aucun projet ni branche de qualification Helpeat distincte. La recette requiert un projet isolé et des connexions de session autorisées. Le jeu d’essai peut être synthétique. Une branche supplémentaire peut avoir son propre coût. [Facturation des branches Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/branching)

- Installer la [migration nationale](../../supabase/migrations/20261221120330_helpeat_outing_national_catalogue.sql) dans l’isolat. En production, conserver `HELPEAT_OUTING_FAST_READ=false` et l’ancienne route tant que la qualification est en cours.
- Utiliser le [client de maintenance](../../scripts/helpeat-outing-national.mjs) avec Node 24 et le module épinglé `pg@8.16.3`. Configurer par l’environnement les connexions `HELPEAT_OUTING_SOURCE_DB` et `HELPEAT_OUTING_CATALOGUE_DB`, l’identifiant `HELPEAT_OUTING_SOURCE_EPOCH` et le chemin `HELPEAT_OUTING_BENCH_PG_MODULE`. Prévoir une nouvelle époque après restauration ou remplacement de la base source.
- Programmer `preview` puis `prepare-edge` si un volume connu justifie un calcul anticipé. Déclencher la commande `nightly` sur le runner de maintenance à 16 h 46 UTC. Elle enchaîne la capture et la préparation Edge avec l’URL et le jeton du worker isolé. Si le consommateur est interrompu, reprendre `prepare-edge` avec l’UUID capturé après expiration du bail. Les tâches SQL dédiées prennent en charge la bascule de minuit et le nettoyage. [Planification SQL](../../scripts/sql/helpeat-outing-national-schedule.sql)
- Construire deux publications consécutives et vérifier leur manifeste, les composants réutilisés, la cohérence FR/VI, les références V14 et les protections immédiates. Dans cet isolat, activer `HELPEAT_OUTING_NATIONAL_QUALIFICATION=true` pour la sonde du worker. Envoyer sous son jeton un objet POST avec `mode: "probe"`, l’UUID `release` et un objet `search` au format E. La sonde retourne le temps CPU du processus Edge, la mémoire, le temps de lecture et le volume. Inclure une zone urbaine dense et une préparation simultanée avec les données synthétiques. Le mode de qualification se règle dans l’environnement isolé.
- Vérifier les échecs de capture, l’interruption d’un lot, une clôture manquée et le retour au lecteur historique. Comparer les deux identifiants de publication pendant des recherches avant et après minuit. La recette technique utilise des réponses simulées de Terra.

## Déploiement progressif et retour arrière

Après qualification hébergée et autorisation explicite, installer le producteur indépendant, construire deux publications de la source cible et vérifier leur passage naturel de minuit. Déployer la route avec le drapeau désactivé pendant l’observation. La PWA de référence utilise le même protocole d’UUID. Les nouvelles tâches ont leurs propres noms et n’appellent aucun Cron existant.

En cas de régression, remettre `HELPEAT_OUTING_FAST_READ=false` pour retrouver le lecteur E historique. Conserver la révision Edge de référence. Pour suspendre aussi le producteur, arrêter le client de capture et exécuter le [retrait des tâches dédiées](../../scripts/sql/helpeat-outing-national-unschedule.sql). Les publications et les journaux restent disponibles. Une session qui utilisait un UUID ouvre alors une nouvelle recherche. Une réactivation du producteur passe par deux publications de contrôle.
