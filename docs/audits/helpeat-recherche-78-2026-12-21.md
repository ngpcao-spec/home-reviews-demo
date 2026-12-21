# Helpeat — Échecs de recherche de restaurants du 21 décembre 2026

Le correctif reste sur une branche de test. La version de référence est la route publique `restaurant-light-v12-test/public`, Edge v16. Les cinq fichiers de la route, de la lecture du catalogue et du moteur examinés correspondent à `b912fd3e8faf52ee31377d412e72d3ea40a3e4dd` après normalisation des fins de ligne. Les vérifications de production ont été effectuées en lecture seule. [Source de production vérifiée](https://github.com/ngpcao-spec/home-reviews-demo/commit/b912fd3e8faf52ee31377d412e72d3ea40a3e4dd)

## Incident confirmé

- **Recherche 78, 15 h 45 au Vietnam.** Le journal applicatif enregistre la trace `29c35bdb-136e-4385-a034-6b15df81e8b3`, l’erreur `outingUnavailable`, 32,556 s au total et 338 ms d’authentification. La route traduit cette erreur en HTTP 503. Aucun candidat n’avait été préparé et Terra n’a pas été appelé.
- **SQL.** PostgreSQL a annulé deux exécutions de `helpeat_outing_d_catalog` avec `57014` à **15 h 45 min 07,975 s** et **15 h 45 min 23,570 s**. Le second contexte contient le bloc `WITH venues` de calcul de l’empreinte et `helpeat_menu_cleanup_ready`, après le chargement du catalogue de base. La première annulation ne fournit pas de cadre interne exploitable. Le code de la route relance la même lecture une fois après un délai de 250 à 500 ms lorsque PostgREST renvoie un dépassement SQL. Les données établissent un dépassement du délai d’exécution. La part d’un éventuel verrou ou de la charge matérielle reste indéterminée.
- **Recherche 77.** La publication culinaire avait été réutilisée. Le catalogue a néanmoins transmis **13 094 049 octets** pour **deux candidats**, avec **5 998,193 ms SQL** et **10 963,661 ms de temps RPC**. Il s’agit de la taille applicative lue par la fonction Edge. Le journal sépare ces mesures de l’appel Terra de cette recherche.

## Travail réalisé à chaque recherche

| Fonction | Comportement constaté |
| --- | --- |
| `public.helpeat_outing_d_catalog` | Attend le catalogue complet, extrait les champs de tous les établissements, valide les lots de nettoyage, retrouve les publications, puis recalcule l’empreinte des menus et des preuves. Une publication D compatible évite la compilation des preuves, après ces contrôles. |
| `public.helpeat_outing_catalog_timed` | Mesure la lecture commune. La lecture directe reste possible si la projection est désactivée. |
| `private.helpeat_common_outing_read` | Assemble tous les établissements et rapports en un document JSON. Les changements en attente peuvent entraîner une lecture avec intégration des deltas, ou une lecture directe si cette voie échoue. |
| `private.helpeat_menu_cleanup_ready` | Vérifie le lieu actif, la publication, la révision du profil et l’admission. Calcule le SHA-256 de `source_raw` et de l’agrégat JSON des associations manuelles, même sur une lecture qui réutilise la publication D. |
| `public.helpeat_outing_d_publish` | Enregistre la compilation D par langue et empreinte, avec un contrôle de l’ordre des publications. Le traitement ne produit pas un index de présélection et ne supprime pas le coût de vérification du prochain appel. |

La projection commune était active au contrôle. Le catalogue commun comptait 243 lignes et deux établissements avaient un changement pertinent en attente. Cette observation est postérieure à l’incident et ne fixe pas la source utilisée par la recherche 78.

## Correctif isolé

Le lecteur rapide sert un **index préparé par langue**. Il contient les champs utilisés par les règles E, les preuves d’ambiance calculées à partir de leurs sources et les données culinaires nécessaires aux décisions D. La présélection conserve l’ordre, les horloges, les filtres géographiques, les exclusions par identifiant et Place ID et le calcul de `more`. Après cette présélection, la route hydrate **au plus les 20 candidats existants**. Les cartes, les rapports et les menus utilisés par le prompt se reconstruisent depuis les fiches correspondantes de la même publication. Le prompt, le niveau Terra Medium, les scores, les preuves V14 et la clé de recommandations restent identiques pour les mêmes données.

La vérification de compatibilité lit les révisions et les versions des lignes utiles. Elle conserve l’identifiant exact de publication entre les deux appels. Elle ne désérialise pas les menus bruts et ne lance ni `helpeat_menu_cleanup_ready` ni la reconstruction des offres sur le chemin préparé. Elle tient notamment compte des corrections manuelles, des variantes, des offres V14 actives, des changements en attente et des établissements désactivés. Le premier appel qui rencontre un jeu de sources incompatible peut réserver un seul réchauffement par langue. L’appel historique de préparation vérifie le bail dans le même instantané et conserve le chemin RPC utilisé par la protection du verrou partagé. La publication est atomique et recontrôle la compatibilité avant de remplacer la précédente. [Transactions PostgreSQL 17](https://www.postgresql.org/docs/17/transaction-iso.html)

La dernière publication reste utilisable tant que ses sources sont compatibles. Une incompatibilité constatée entre les deux lectures, une source directe ou un réchauffement qui n’aboutit pas conduit à une indisponibilité explicite avant Terra. Le démarrage à froid effectue au plus une lecture historique par rafraîchissement et reste exposé au délai de cette lecture. Un autre appel peut reprendre après expiration du bail de 90 s. Aucun délai SQL global ne change.

Les nouveaux RPC sont réservés à `service_role`. Le commutateur `HELPEAT_OUTING_FAST_READ` est désactivé par défaut et ne s’applique qu’à la recherche publique E. Aucune tâche Cron et aucun lecteur Daily ou HOME Reviews ne sont modifiés. [Droits des fonctions Supabase](https://supabase.com/docs/guides/database/functions)

## Mesures hors production

Comparaison PostgreSQL natif **17.12**, cinq passages par scénario, anciennes fonctions SQL capturées en lecture seule. Le corpus de référence contient **121 établissements**. Le second jeu mesure le volume avec **242 établissements**, dont 121 copies isolées à identifiants synthétiques. Les choix comparés viennent uniquement du corpus archivé. Le SQL optimisé additionne la lecture de l’index et celle des fiches retenues. Les octets correspondent aux documents JSON sérialisés par PostgreSQL, hors compression réseau.

| Recherche | Candidats | SQL sur 121 | SQL sur 242 | JSON sur 242 | Baisse |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hai san tuoi | 5 | 96 → 60 ms | 278 → 101 ms | 8,62 → 2,50 Mo | −71 % |
| Tom nuong | 9 | 102 → 64 ms | 285 → 105 ms | 8,62 → 2,78 Mo | −68 % |
| Nha hang am cung | 19 | 110 → 92 ms | 307 → 132 ms | 8,62 → 3,75 Mo | −57 % |
| Hải sản tươi, không gian ấm cúng | 2 | 114 → 61 ms | 332 → 111 ms | 8,62 → 2,38 Mo | −72 % |

La lecture optimisée la plus longue du jeu à 242 établissements a duré **191 ms**. Les deux langues occupent environ **9,60 Mo** de tables et d’index dans ce jeu local. L’objectif de moins d’une seconde est atteint sur ces lectures préparées. Les données de l’incident ne permettent pas de reproduire exactement la charge de production et l’origine de la recherche. Le RPC Edge → Supabase au volume réel reste à mesurer sur un environnement de recette Supabase, ainsi que les invalidations successives pendant des imports ordinaires.

## Non-régression et conditions d’activation

Les **12 scénarios** de l’archive VI et FR donnent les mêmes candidats et groupes dans le même ordre, avec les mêmes références de plats, les mêmes demandes Terra et les mêmes clés de cache. Pour une même réponse Terra simulée, les résultats publics sont identiques. Les cas couvrent notamment les trois requêtes demandées, les négations, les recherches sans souhait et les exclusions cumulatives. **160 tests Edge et SQL** et **24 tests PWA** sur les horaires, les recherches supplémentaires, les coordonnées et l’accès ont réussi. Le contrôle Deno de l’entrée Edge a réussi. Les tests isolés couvrent aussi le rejet d’une preuve modifiée, la désactivation d’un établissement et l’absence de relance après un `57014` sur le nouveau chemin. Aucun appel IA n’a été lancé.

Avant activation, constituer les deux publications en VI et FR avec le lecteur de préparation, sans passer par la branche d’appel à Terra. Mesurer le taux de publications incompatibles et le coût des réchauffements pendant des imports ordinaires en recette. Vérifier les latences HTTP Edge → Supabase et la cohérence d’une recherche supplémentaire. Le retour arrière consiste à remettre `HELPEAT_OUTING_FAST_READ` à `false`. Le lecteur actuel reste présent et les publications précédentes sont conservées.

Le contrôle final de production confirme les horaires et empreintes des jobs 37, 53, 55 et 56 à l’identique. Le pilote du job 37 reste à `20 20 * * *` GMT. Le nouveau RPC de lecture est absent de production et `pg_stat_statements` conserve son horodatage de réinitialisation. Aucun changement de production, aucun déploiement et aucun test de charge.

- [Rejeu comparatif et mesures détaillées](./helpeat-recherche-78-2026-12-21.json)
- [Migration de test du prototype b59b63a](../../tests/fixtures/helpeat-outing-fast-b59.sql)
- [Benchmark PostgreSQL isolé](../../scripts/benchmark-helpeat-outing-fast-read.mjs)
