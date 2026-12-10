# Light V12 V14 · Validation isolée de la projection C

## Périmètre

Le banc exécute PostgreSQL 17 natif, PostgREST et la véritable fonction Edge de test dans Deno. Il utilise une base et des serveurs réservés à la boucle locale. Le trajet de l’Edge jusqu’à la RPC passe par des requêtes HTTP réelles et reçoit le catalogue complet. L’identité Google est simulée. Aucun appel IA et aucun déploiement en production.

Le catalogue Light V12 utilise l’instantané V14 figé de 103 établissements et 2 159 termes. Les menus publiés sont rejoués dans leur intégralité. La migration de projection `helpeat-daily` est exécutée telle quelle sur les mêmes tables. Le banc fournit des pièces de test pour les tables et les interfaces absentes de l’instantané, notamment les offres individuelles V14 côté quotidien et les avis unitaires reconstruits depuis leurs agrégats. Les deux projections sont ainsi testées ensemble avec des volumes définis, sans exporter les avis bruts ni les données alimentaires.

Les sept requêtes comparent les mêmes critères et le même jour de semaine. Le créneau de 19 h a été reporté à la prochaine date compatible avec le contrôle horaire de l’API. La configuration C, Terra Medium, la présélection et les menus complets sont conservés.

## Lectures, volumes et reconstructions

| Mesure, sept scénarios | Lecture directe | Projection | Réduction moyenne |
|---|---:|---:|---:|
| SQL moyen | 459,6 ms | 22,4 ms | 95,1 % |
| Edge → PostgREST moyen | 502,3 ms | 52,7 ms | 89,5 % |
| API moyenne | 1 006,4 ms | 526,6 ms | 47,7 % |
| API maximale | 1 176,2 ms | 619,3 ms | — |
| Corps RPC par réponse | 3 381 639 octets | 3 381 578 octets | 61 octets |

| Opération | Light V12, 103 établissements | Catalogue quotidien, 56 établissements |
|---|---:|---:|
| Reconstruction complète | 688,7 ms | 80,5 ms |
| CPU PostgreSQL pour la reconstruction | 656,3 ms CPU | 78,1 ms CPU |
| Rafraîchissement de six établissements, moyenne sur trois essais | 88,6 ms | 22,7 ms |
| Intervalle observé pour ces rafraîchissements | 68,4–108,2 ms | 19,4–27,8 ms |

Les reconstructions ont utilisé environ un cœur PostgreSQL chacune pendant leur exécution. Le catalogue transmis représente environ 3,38 Mo dans les deux cas. Le gain porte principalement sur la reconstruction évitée.

Les mesures SQL proviennent d’`EXPLAIN ANALYZE` et les mesures API incluent la demande HTTP et la réception du résultat. Le temps Edge → PostgREST inclut la réponse complète, sur le réseau local. Les octets comptés correspondent au corps de la réponse RPC reçu par l’Edge. [Documentation Supabase sur les plans de requête](https://supabase.com/docs/guides/api/query-plans)

Les comparaisons vérifient la parité complète de Light V12 en VI et FR, ainsi que l’égalité de la projection quotidienne avec sa reconstruction après actualisation. Les sept réponses Edge concordent entre lecture directe et projection. L’accès direct à la RPC projetée depuis un compte utilisateur est refusé. Les 36 tests ciblés Light V12 et le benchmark de régression PGlite ont réussi.

## Imports et coexistence

| Mesure, trois vagues par mode | Catalogue quotidien seul | Deux projections |
|---|---:|---:|
| Durée murale moyenne par vague | 26,2 ms | 29,5 ms |
| Durée murale médiane | 27,0 ms | 31,2 ms |
| Min. et max. de la durée murale | 21,0–30,4 ms | 26,0–31,3 ms |
| CPU PostgreSQL cumulé par vague, min. et max. | 0,0–78,1 ms CPU | 93,8–125,0 ms CPU |
| Écritures réussies | 5 400 sur 5 400 | 5 400 sur 5 400 |

Le surcoût moyen de la vague d’import est de **3,3 ms** sur le banc. Les plages se recouvrent et les fenêtres CPU sont courtes. La valeur basse à zéro reflète la résolution du compteur sur ces fenêtres. Les résultats CPU ne permettent pas d’extrapoler la charge cloud. Les deux files se vident après rafraîchissement et les deux catalogues correspondent ensuite à leurs sources.

Chaque essai utilise quatre connexions concurrentes, avec douze transactions et 1 800 avis au total. Le banc reproduit les écritures qui sollicitent les projections. Il insère les notes avec déduplication des avis, puis marque les rapports concernés `CORPUS_CHANGED`. La collecte, les traductions et les étapes d’analyse externes sont hors mesure. Les chiffres CPU correspondent à la somme des temps CPU des processus PostgreSQL du banc, rapportée à un cœur pendant l’essai.

## Fréquence du retour à la lecture directe

- Au repos, **0 lecture directe sur 7**.
- Après un import et avant le rafraîchissement, **3 sur 3**. Après vidage de la file, les trois essais repassent sur la projection.
- Sous quatre vagues d’imports et deux clients API concurrents, **1 sur 12** avec un worker lancé toutes les 350 ms. La lecture de secours a pris **2 438,5 ms**.
- Dans ce dernier essai, **9 des 11 lectures projetées** ont elles aussi dépassé une seconde, avec un maximum de **1 687,6 ms**. L’objectif est atteint au repos sur le banc. Il n’a pas été tenu sous cette charge combinée.

Light V12 revient à la source directe dès qu’une mise à jour est en attente, puis utilise de nouveau la projection après le traitement de la file. Le catalogue quotidien garde son comportement de publication. Pour valider les deux chemins ensemble, le banc cadence le worker local et mesure également des lectures avant tout rafraîchissement. Le taux d’observation dépend du rythme des imports et de celui du worker.

## Réconciliation et retour arrière

- Le worker lance une réconciliation complète lorsque la dernière reconstruction a plus de six heures. Le test a introduit une divergence dans la projection locale sans événement dans la file, puis a vérifié sa correction et le changement de révision en 615,2 ms.
- `select private.helpeat_outing_set_refresh_enabled(false)` force la lecture directe et bloque les rafraîchissements, y compris ceux demandés manuellement. Les événements continuent d’être enregistrés. Le test confirme que `helpeat-daily` continue à publier pendant l’arrêt de Light V12.
- La réactivation exige une reconstruction complète. Le prochain passage du worker l’a réalisée en 654,1 ms avant de rendre les données projetées à la RPC. Si nécessaire, arrêter également le job Light V12 avec `select cron.unschedule('helpeat-outing-projection')`. La configuration de test place Light V12 sur les minutes impaires et laisse le job quotidien sur les minutes paires. [Configuration Cron de test](../../scripts/sql/helpeat-outing-projection-cron.sql)

## Limites et reproduction

Le banc mesure la pile locale et des écritures reproductibles sur l’instantané. Le routage de l’Edge Supabase hébergé, la validation Google réelle, pg_cron en fonctionnement et la charge du compute cloud n’ont pas été mesurés. Le seuil d’une seconde doit être vérifié sur l’infrastructure cible, y compris pendant les fenêtres de retour à la lecture directe. [Supabase Edge Functions en local](https://supabase.com/docs/guides/functions/quickstart)

Le script accepte l’instantané privé, les définitions SQL d’origine, la migration quotidienne, les binaires et le pilote PostgreSQL, PostgREST et Deno, puis le chemin du JSON. Il démarre ses services sur des ports locaux et les arrête en fin d’exécution. Le banc a utilisé PostgreSQL 17.10, PostgREST 14.17 et Deno 2.9.6. [Script de mesure](../../scripts/benchmark-light-v12-native.mjs) · [Résultats détaillés](projection-c-supabase-isole.json)
