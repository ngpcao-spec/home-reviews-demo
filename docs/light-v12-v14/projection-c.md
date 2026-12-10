# Helpeat · Light V12 V14 · Configuration C

La version de test conserve GPT‑6.1 Terra Medium, la présélection adaptative C et un maximum de 20 candidats. Le parcours propose jusqu’à 10 résultats, avec une répartition dynamique de 7 choix principaux et 3 alternatives par défaut, et un seul appel IA par recherche. Les vérifications décrites ici ont utilisé des réponses archivées. Aucun appel IA payant ni déploiement n’a eu lieu.

## Plats et réserves

- Le format compact ajoute `dm`, les positions des plats documentés qui correspondent à la recherche ou expliquent la présence d’une alternative. Les menus normalisés restent complets. Pour les choix principaux, Terra peut aussi retenir un plat pertinent dont le libellé n’a pas été reconnu par la présélection.
- Lorsqu’une alternative est retenue, le serveur affiche d’abord les plats qui justifient son lien avec la demande. Si la réponse ne propose aucun de ces plats malgré une correspondance documentée dans le menu, le serveur affiche un plat lié à la demande et formule une justification factuelle à partir du menu.
- Les réserves documentées sont conservées. Le rendu fusionne les répétitions exactes et certaines paraphrases vérifiables. Une observation qui ajoute une fréquence, un horaire, une nuance ou un problème distinct est conservée. Le rapport HOME Reviews et les observations transmises à Terra restent complets.
- Le prompt du canal V14 de test intègre deux consignes ciblées pour exploiter `dm` et éviter de reformuler plusieurs fois la même réserve. Le cache de ce canal passe à `compact_v1:menu-v14-c-2`, avec le préfixe habituel s’il est configuré.

Le rejeu « Món Nhật » affiche **Beef Bulgogi with Rice** chez MaXi’s à la place de Ribeye Steak et Spaghetti Bolognese. Le Bulgogi reste présenté comme une alternative. Chez Green Home et MaXi’s, les suggestions principales de fruits de mer ont été conservées, y compris lorsqu’un libellé anglais ne figurait pas dans les repères déterministes.

Dans le scénario multicritère, I Restaurant conserve les réserves sur la musique live, l’attente, le suivi du service et la préparation des fruits de mer. Green Home conserve le témoignage d’un client sur la musique. Mai Hương conserve à la fois la présence documentée de musique live et le témoignage sur son volume.

## Audit du chemin de lecture

Le parcours Helpeat appelle `public.restaurant_light_v12_helpeat_source`. Cette fonction construit le catalogue de base, y compris une première jointure de rapports dont le résultat sera remplacé. Elle reconstruit ensuite les rapports admissibles, puis calcule la moyenne et le nombre d’avis conservés. L’assemblage des rapports, des menus et du JSON complet est répété à chaque recherche, y compris avant de vérifier le cache des recommandations.

Une mesure SQL en lecture seule dans Supabase a donné **6 003,686 ms**, avec 3 174 blocs temporaires lus et 3 182 écrits. Le compteur PostgREST de la même RPC affichait **10 exécutions**, avec **3 999,314 ms en moyenne**, un minimum de **1 439,825 ms** et un maximum de **7 638,852 ms** côté PostgreSQL. Ce compteur exclut le transfert réseau et le traitement dans l’Edge Function.

Les requêtes de comparaison en lecture seule ont confirmé l’égalité JSON exacte de la requête de construction refactorisée avec la source réelle, à la fois en VI et en FR. Chaque comparaison portait sur le catalogue complet de **103 établissements** et **2 159 termes** dans son propre instantané transactionnel. La [mesure SQL](https://supabase.com/kb/troubleshooting/understanding-postgresql-explain-output-Un9dqX) suit le plan `EXPLAIN ANALYZE`.

## Projection

- Le [prototype SQL](../../scripts/sql/helpeat-outing-projection.sql) assemble à l’avance une fiche par établissement. Il réutilise le lecteur des menus V14, le correctif de menus et le calcul des notes conservées de Helpeat. Il comprend les catégories, spécialités, menus, rapports, notes et nombres d’avis, horaires et caractéristiques. La sélection d’un rapport conserve les contrôles d’identité et la prise en compte de `CORPUS_CHANGED`.
- La projection quotidienne est spécialisée dans les plats et les établissements de street food. Son contrat diffère de celui de Light V12. Le prototype réutilise les fonctions métier communes et stocke une seule fiche Light V12 par établissement, sans recopier les prix, visuels ou données de recommandation quotidienne. Le référentiel des plats est stocké une seule fois. Une variante FR est stockée uniquement si le départage des rapports par langue change l’ordre.
- Les changements HOME Reviews alimentent une file dédupliquée par établissement. Un rafraîchissement reconstruit les établissements concernés et retire les fiches devenues inéligibles. Les modifications globales qui peuvent affecter plusieurs établissements, comme le référentiel ou un changement de configuration partagée, marquent une reconstruction complète. Un jeton d’événement protège les nouvelles entrées pendant un rafraîchissement. Un verrou empêche deux rafraîchissements simultanés.
- La révision augmente lors d’une modification effective du catalogue assemblé. Tant que la file contient des changements, la RPC de test renvoie la source directe. La révision est accessible au rôle serveur. La clé de cache reste liée au contenu pertinent de la recherche, ce qui évite de faire expirer les résultats à cause d’un changement sans rapport.
- La RPC de lecture est réservée à `service_role`. Le raccordement Edge utilise `RESTAURANT_LIGHT_V12_TEST_PROJECTION=true` uniquement avec le canal V14 de test. Le prototype est hors du répertoire des migrations.

## Mesures comparables

| Mesure locale | Avant | Avec projection | Réduction |
|---|---:|---:|---:|
| SQL moyen | 425,1 ms | 24,7 ms | 94,2 % |
| SQL médian | 407,4 ms | 23,7 ms | 94,2 % |
| API locale moyenne | 1 084,3 ms | 690,7 ms | 36,3 % |
| API locale maximale | 1 202,8 ms | 818,0 ms | 32,0 % |

Construction complète en 496,5 ms. Rafraîchissement incrémental d’un établissement en 28,0 ms. Les sept lectures de l’API locale avec projection sont restées sous une seconde. [Mesures détaillées](projection-c.json)

Les mesures comparent sept exécutions de chaque chemin sur le même instantané V14, avec alternance de l’ordre. SQL est mesuré par `EXPLAIN ANALYZE` dans PGlite. Pour l’API locale, HTTP traverse le vrai handler Light V12. L’identité et le cache de recommandations sont simulés, le fournisseur est bloqué et la mesure inclut le chargement du catalogue et la préparation C.

Les libellés V14 déjà publiés sont rejoués tels quels. Les notes et volumes d’avis sont reconstruits à partir de leurs agrégats pour la comparaison locale. L’ordre des noms peut différer entre la collation PGlite et celle de Supabase, ce qui a nécessité de remapper les anciennes références de plats par libellé dans le rejeu local. Les deux chemins locaux ont produit le même catalogue JSON et les mêmes références entre eux.

La cible d’une seconde est évaluée sur cette API locale. La latence Edge → PostgREST, le coût des triggers lors des imports et les performances en concurrence sur Supabase restent à mesurer en environnement isolé. La RPC transporte encore le catalogue complet, soit environ 3,2 Mo en JSON compact sur l’instantané.

## Résultats sur les sept scénarios

| Scénario | Candidats | Recommandations archivées |
|---|---:|---:|
| Hải sản | 9 | 7 |
| Pizza | 9 | 9 |
| Steak | 15 | 10 |
| Món Nhật | 8 | 8 |
| Món chay | 5 | 5 |
| Découverte | 11 | 10 |
| Multicritère | 12 | 8 |

Les sept scénarios ont conservé les mêmes candidats, groupes, positions et menus entre les chemins SQL, ainsi que des requêtes Terra identiques entre ces deux chemins. Les 57 recommandations archivées ont été rejouées. La suite de non-régression a réussi 621 tests sur 32 fichiers. Le benchmark vérifie aussi les permissions, le comportement pendant une actualisation, les modifications de menus, notes et horaires, le traitement des rapports obsolètes, le retrait d’un établissement et le rafraîchissement du référentiel.

## Reproduction et validation hébergée isolée

1. Exporter en lecture seule les quatre définitions d’origine avec `pg_get_functiondef`, dans l’ordre suivant. `public.restaurant_light_v12_source(uuid,text)`, `public.restaurant_light_v12_test_source(uuid,text)`, `private.helpeat_add_review_ratings(jsonb)`, `public.restaurant_light_v12_helpeat_source(text)`. Enregistrer chaque définition comme instruction SQL terminée.
2. Utiliser l’instantané privé dont le SHA‑256 figure dans les résultats. Le [benchmark local](../../scripts/benchmark-light-v12-projection.ts) accepte le chemin de l’instantané, celui des définitions SQL, puis celui du JSON de sortie.
3. Pour une validation Supabase isolée, installer le prototype puis exécuter `select private.helpeat_outing_refresh(true)`. Mesurer l’égalité FR/VI et les temps SQL et PostgREST avant de basculer le canal de test.
4. Dans cet environnement isolé, programmer le rafraîchissement incrémental `select private.helpeat_outing_refresh(false,20)` via Supabase Cron. Rejouer des lots réels de mises à jour, mesurer leur impact sur les imports et vérifier que la file se vide. Activer le flag de lecture du canal de test une fois la file vide. [Supabase Cron](https://supabase.com/docs/guides/cron)
5. Pour revenir au chemin direct, désactiver le flag du canal de test et arrêter sa tâche Cron. Reconstruire la projection avant toute réactivation après un arrêt de la collecte des changements.

Les résultats de test et le prototype sont publiés sur `test-light-v12-v14`.
