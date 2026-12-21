# Helpeat · Catalogue quotidien de la recherche de restaurants

## Diagnostic

La recherche publique 78 a répondu HTTP 503 après 32,556 s. Les deux lectures de `helpeat_outing_d_catalog` ont expiré avec le code SQL 57014, avant toute réservation Terra. Pour la recherche 77, le même parcours a transféré 13 094 049 octets pour deux candidats. Le [diagnostic de l’incident](helpeat-recherche-78-2026-12-21.md) décrit les calculs répétés dans la vérification des menus prépubliés, la lecture commune, l’empreinte D et le repli historique.

Le prototype `b59b63a` avait séparé la présélection et l’hydratation. Son empreinte globale était toutefois calculée à chaque lecture, et une recherche pouvait prendre un bail pour reconstruire la publication après un changement. Le candidat quotidien réutilise l’index E et l’hydratation de ce prototype. Les calculs de préparation sont pris en charge par un worker indépendant.

Révisions de la qualification hors production. [Code serveur f38d5f7](https://github.com/ngpcao-spec/home-reviews-demo/commit/f38d5f760980cdc3b17c92804890d92aa199ec2d) · [PWA ddfce07](https://github.com/ngpcao-spec/helpeat/commit/ddfce078d741f94566a368d97a335fcd8f17d3bf)

## Clôture et publication

| Heure Vietnam | UTC | Opération |
| --- | --- | --- |
| 23 h 46 | 16 h 46 la veille du jour de service | Capture unique avec clôture au `statement_timestamp()` du début de la lecture, entre 23:46:00 inclus et 23:47:00 exclu |
| 23 h 47 à 23 h 57 | 16 h 47 à 16 h 57 | Compilation des lots de huit établissements, au maximum quatre lots attribués par minute |
| 23 h 58 et 23 h 59 | 16 h 58 et 16 h 59 | Assemblage des index et validation de la publication complète |
| 00 h 00 | 17 h 00 la veille du jour de service | Bascule atomique du pointeur et publication FR/VI sous le même UUID |
| 00 h 11 | 17 h 11 la veille du jour de service | Purge bornée à une publication hors rétention |

Le worker capture le catalogue commun prêt, ses notes et ses rapports, les deux jeux de preuves linguistiques et les références des offres sur une transaction PostgreSQL `REPEATABLE READ, READ ONLY`. Il prend la composition métier et les rapports VI du lecteur D, ainsi que les rapports FR de la même révision dans la même transaction. Le repli FR sur le rapport VI existant reste celui du catalogue commun. Les modifications validées après le début de la capture entrent dans la publication suivante. Le traitement refuse un catalogue commun dont les changements pertinents ou erreurs de rapport restent en file. La route de lecture source conserve le chemin RPC prévu par l’optimisation du verrou des établissements partagés. [Transactions PostgREST](https://docs.postgrest.org/en/stable/references/transactions.html)

La capture est enregistrée avant la compilation E. Chaque lot reçoit son fragment sous bail expirant et utilise cette capture en cas de reprise. Chaque lot peut être attribué deux fois au maximum. La compilation en une seule invocation dépassait la limite CPU documentée pour Supabase Edge. L’assemblage SQL réunit les fragments dans leur ordre d’origine et valide les deux index ainsi que les fiches partagées. Il vérifie les champs métier communs, les termes, les entrées du classement et le contenu capturé. Si une étape échoue, son écriture est annulée. La bascule ne peut prendre qu’un instantané préparé avant minuit, pendant la première minute du jour, et conserve le pointeur précédent si aucun candidat valide ne peut être verrouillé immédiatement. Le nettoyage s’exécute dans une transaction distincte. [Limites des fonctions Edge hébergées](https://supabase.com/docs/guides/functions/limits)

L’installation des cinq tâches dédiées est une opération explicite, indépendante de la migration. Le worker est authentifié par un secret dédié dans Vault. La préparation dispose d’au plus 44 attributions par nuit, soit 352 établissements sans reprise. Vérifier la marge de cette fenêtre lorsque le catalogue grandit. Les scripts de préparation utilisent exclusivement leurs propres noms de jobs. [Planifier une Edge Function avec Supabase Cron](https://supabase.com/docs/guides/functions/schedule-functions)

## Parcours d’une recherche

1. Le lecteur choisit l’UUID actif au début de la requête ou réutilise celui transmis par « Tìm quán khác ». L’ancien instantané reste consultable pendant 24 heures après son remplacement. Une session sans UUID déjà commencée avant la bascule doit relancer une première recherche.
2. Il lit l’index de présélection de la langue demandée, retire les établissements temporairement interdits et applique les invalidations de plats. La zone, les coordonnées du client, les distances, la date de visite, l’heure, les préférences et les exclusions cumulées conservent le traitement E.
3. Il hydrate au plus 20 fiches détaillées, sous le même UUID. Un contrôle léger vérifie que les exclusions sensibles n’ont pas changé avant de servir la réponse, y compris lors d’une réutilisation du cache serveur.
4. La réservation de recherche inclut l’UUID, la version de compatibilité et l’état des restrictions utiles. Un import ordinaire ne change pas ces éléments pour la journée en cours. Les clés E historiques et celles d’une nouvelle publication restent indépendantes.

Les lectures rapides ne font appel ni au calcul de l’empreinte source ni aux fonctions de préparation ou de publication. Le moteur E, le prompt Terra Medium, les preuves V14, les remarques négatives, les scores et la sélection n’ont changé que pour l’application explicite des restrictions.

### Restrictions immédiates

Une suppression, une désactivation, un changement d’identité ou un retrait d’accès explicitement enregistré dans `private.helpeat_outing_daily_withdrawn` retire l’établissement. Une désactivation **manuelle** d’une association de plat connue est distincte du rafraîchissement automatique des menus. Une preuve V14 reliée au plat dans les deux langues permet de masquer les libellés concernés, tout en conservant les autres offres du restaurant. Si une ancienne offre invalidée ne peut être localisée de façon fiable dans le menu figé, l’établissement est masqué par précaution jusqu’à une publication sûre ou à la correction de la source. Les éléments affichés par une session ouverte restent tels qu’ils étaient au moment de leur affichage. Le serveur réévalue toute nouvelle réponse et toute réutilisation de son cache.

## Qualification et mesures

Le [JSON de validation](helpeat-catalogue-restaurants-quotidien-2026-12-21.json) contient les échantillons individuels. PostgreSQL 17.12 a été exécuté sur une boucle locale. Les mesures SQL de chaque scénario sont les médianes de trois paires, avec le lecteur D historique sur publication culinaire déjà disponible. La lecture HTTP locale passe par des connexions PostgreSQL réutilisées et inclut les trois allers-retours du lecteur préparé. Les mesures de présélection proviennent du même instantané et excluent l’appel Terra.

| Mesure hors production | Lecteur historique | Catalogue quotidien |
| --- | ---: | ---: |
| SQL médian, 121 restaurants | 164,0 ms | 96,9 ms |
| Volume médian, 121 restaurants | 4,37 Mo | 1,72 Mo |
| HTTP local médian, quatre recherches, 121 restaurants | 264,0 ms | 176,8 ms |
| Présélection JS médiane, douze recherches | 572,7 ms | 328,7 ms |
| Blocs temporaires écrits, requête SQL de contrôle, 121 restaurants | 556 | 0 |

Sur 121 restaurants, le lecteur préparé réduit le temps SQL médian de 41 % et le volume médian de 61 %. Le maximum SQL mesuré en séquence est de 170,5 ms. Les médianes par étape sont de 50,1 ms pour l’index, 30,4 ms pour les fiches et 16,2 ms pour le contrôle final des restrictions. Elles sont calculées séparément. Le test de concurrence a tenu trois écritures de source ouvertes pendant douze lectures. Toutes ont gardé le même UUID et chargé les fiches attendues, avec un maximum SQL de 409,5 ms pour l’index et les fiches.

Au volume doublé de 242 établissements, la médiane SQL passe de 350,5 à 159,8 ms et le transfert de 8,62 à 2,71 Mo. Le maximum SQL est de 270,8 ms en séquence et 816,0 ms sous les écritures concurrentes simulées. Le HTTP local passe de 808,8 à 265,4 ms sur les quatre cas. Le plan historique écrit 2 686 blocs temporaires sur le cas instrumenté, contre zéro pour le lecteur préparé. Ce second banc duplique le volume des sources avec des identifiants de test. Les critères et les identifiants des résultats de comparaison sont ceux de l’archive de départ.

### Préparation quotidienne et stockage

Les deux publications de 121 restaurants ont nécessité 16 fragments chacune. La capture d’environ 6,96 Mo et son stockage ont pris entre 2,07 et 2,20 s cumulées dans le banc local. Les opérations du banc sur un cycle complet, compilation et assemblage inclus, ont pris entre 6,46 et 7,21 s. Ce total ne comprend pas l’attente entre les horaires Cron. Le pic CPU local par fragment compilé est de 501 ms. La reconstruction D sans réutilisation de preuves compilées a également produit des index FR et VI identiques, avec un pic de 407 ms CPU par fragment.

Le WAL de préparation et d’assemblage se situe entre 14,10 et 19,46 Mo par publication dans cette exécution. Les deux publications occupent 9,41 Mo d’espace alloué pour leurs index et fiches. Les tables de préparation allouent 17,97 Mo de plus après les deux cycles, dont l’espace des captures et fragments déjà retirés et réutilisable par PostgreSQL. La lecture préparée n’a produit ni WAL ni écriture temporaire dans les plans instrumentés. Aucune lecture de bloc depuis le disque n’a été observée sur ces échantillons chauds. La disponibilité I/O et le CPU du projet Supabase nécessitent une mesure hébergée.

Au volume de 242 établissements, les deux publications sont assemblées à partir de 31 lots chacune. Le plus coûteux a pris 750 ms de CPU local, et la préparation représente entre 12,09 et 12,56 s d’opérations cumulées et environ 27,86 Mo de WAL par publication. Les deux publications occupent environ 18,31 Mo pour les index et fiches. Les différences d’espace temporaire entre les deux tailles dépendent aussi de la récupération de place par PostgreSQL.

### Non-régression et incidents simulés

| Statut | Contrôle |
| --- | --- |
| OK | 276 tests Edge et SQL sur la recherche, la sélection et la réservation. Les tests ciblés de production des fragments, renouvellement des baux et assemblage ont été rejoués après le découpage. |
| OK | 117 tests PWA sur la branche issue du dernier `main`, dont les suites ciblées d’horaires, de carte, d’accès et d’historique de recherche. Build Vite et contrôle Deno des deux entrées Edge réussis. |
| OK | 12 scénarios archivés FR et VI. Comparaison des candidats et groupes ordonnés, du prompt compact, des références de plats, et des résultats publics pour la même réponse simulée. Les quatre cas principaux sont détaillés dans le JSON. |
| OK | Bascule FR et VI à minuit simulé. Même UUID de part et d’autre du passage de minuit pour une requête ou sa continuation. Contrôle séparé d’un rapport FR distinct et du repli FR sur VI. |
| OK | Une préparation ou un fragment manquant conserve la publication précédente. Un fragment interrompu reprend les mêmes données après expiration de son bail. L’ancien bail ne peut plus écrire. Des publications antérieures sont restées présentes après un redémarrage local du serveur PostgreSQL pendant un essai du lecteur historique. |
| OK | Imports simultanés simulés, exclusions cumulatives, plat invalidé avec référence stable, retrait prudent en l’absence de référence, établissement désactivé, droit retiré et réutilisation du cache serveur soumise au contrôle courant. |
| Non vérifié | Latence Edge vers Supabase hébergé, limite CPU effective du runtime hébergé, passage Cron naturel, charge CPU et Disk I/O du projet, et taux de réutilisation du cache en trafic réel. |

L’archive fournit un jeu de rapports utilisé pour les comparaisons FR/VI. La localisation indépendante des rapports FR a été contrôlée sur des données de test dédiées. Le taux de cache réel reste à mesurer. Le test de réservation vérifie la même clé lors d’une répétition dans un UUID, une clé distincte après la publication suivante et le rejet d’une réponse mise en cache lorsque l’état des restrictions a changé. Aucun appel Terra payant n’a été exécuté.

## Préparation du déploiement

1. Après autorisation, confirmer les fonctions sources et leurs droits sur le projet cible. Vérifier que l’ancienne migration de prototype `20261221090000_helpeat_outing_fast_read.sql` n’a pas été appliquée. Elle est maintenant archivée comme fixture. Appliquer uniquement la [migration quotidienne](../../supabase/migrations/20261221100408_helpeat_outing_daily_publication.sql).
2. Déployer la [fonction de préparation](../../supabase/functions/helpeat-outing-daily-prepare/index.ts) et provisionner son secret via Vault. Garder `HELPEAT_OUTING_FAST_READ` désactivé. Activer ensuite le [script de planification](../../scripts/sql/helpeat-outing-daily-schedule.sql) dans l’environnement de qualification autorisé. Contrôler les limites CPU et mémoire de la fonction, le statut de la capture, les résultats de compilation et la marge du projet. [Limites des fonctions Edge hébergées](https://supabase.com/docs/guides/functions/limits)
3. Construire et contrôler deux publications successives avec les données réelles avant de basculer le lecteur. Vérifier pour chaque UUID les deux langues, le nombre de restaurants et de menus, les fiches, le statut des protections et le maintien de l’ancienne publication quand une préparation échoue. Mesurer la latence DB et HTTP hébergée sans requête Terra et sans test de charge sur la production.
4. Publier d’abord la PWA compatible avec l’UUID de publication. Déployer ensuite la route E avec le serveur rapide désactivé. Activer `HELPEAT_OUTING_FAST_READ=true` après les contrôles et la validation de l’utilisateur. Vérifier l’accès, les zones dans les deux langues, la version effectivement utilisée par les RPC, la compatibilité des anciennes sessions et les journaux techniques.
5. Surveiller les deux premières bascules. Vérifier la révision du catalogue et la file existante du job 55 en observation uniquement. Comparer des fenêtres de charge naturelles équivalentes.

## Retour arrière

- Remettre `HELPEAT_OUTING_FAST_READ=false` et vérifier que l’instance Edge active utilise le lecteur E déjà en service. Garder disponible la révision Edge précédente. Une recherche supplémentaire déjà liée à un UUID demande de relancer une nouvelle recherche, sans mélanger les résultats.
- Si le producteur doit également être arrêté, exécuter le [script de désactivation](../../scripts/sql/helpeat-outing-daily-unschedule.sql). Il cible uniquement les noms des cinq nouveaux jobs. Les publications et tables sont conservées. Avant réactivation, reconstruire des publications FR/VI compatibles et vérifier à nouveau la bascule.
- La [branche PWA correspondante](https://github.com/ngpcao-spec/helpeat/tree/codex/helpeat-outing-daily-20261221) n’altère pas le moteur Daily ni les composants de la carte.
