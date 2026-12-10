# Helpeat · Comparaison des projections indépendantes et du catalogue commun

Le déploiement de la deuxième projection reste suspendu. Le contrôle Supabase en lecture seule a relevé le job actif `helpeat-catalog-projection`, exécuté toutes les deux minutes. La comparaison A/B a été réalisée sur la pile isolée PostgreSQL, PostgREST et Deno. Aucun appel IA payant et aucun déploiement en production.

## Architecture mise à l’essai

**A** conserve les deux projections, les deux files et les deux rafraîchissements du banc précédent. **B** stocke une ligne par établissement actif HOME Reviews et traite une file commune dans une seule exécution du worker. Les deux lecteurs conservent leur contrat.

- Daily lit son document déjà assemblé, limité aux établissements street food. Son contrôle de révision à chaud et son contrôle immédiat des établissements désactivés ou dont l’identité a changé restent en place.
- Light V12 lit les caractéristiques, les menus V14 complets et les rapports nécessaires à la configuration C. Le rôle service reste requis. Les rapports sont stockés séparément du menu, avec une variante FR uniquement si l’ordre des rapports change.
- Un lot qui modifie les avis reconstruit les notes concernées une fois. Les mises à jour de rapports n’exécutent que la préparation des rapports. Une modification du menu ou du prix partage une seule lecture des offres V14 entre l’adaptateur Daily et l’adaptateur Light V12.
- Pendant une mise à jour, Daily conserve sa publication courante selon sa règle actuelle. Light V12 superpose les données fraîches du lot en attente aux autres fragments publiés et conserve l’état de lecture non projetée. La superposition n’avance pas la révision et ne vide pas la file. Une lecture avant la toute première reconstruction conserve le repli historique.
- Le worker conserve les nouveaux événements arrivés pendant son traitement. La réconciliation complète périodique est prévue après six heures. Le passage hébergé nécessiterait un seul job Cron en remplacement des workers de catalogue précédents.

Les [constructeurs de test](../../scripts/helpeat-common-catalog-builders.mjs) réutilisent les transformations des lecteurs existants. Le [prototype SQL](../../scripts/sql/helpeat-common-catalog.sql) reste hors du dossier des migrations.

## Résultats A/B

| Mesure sur le banc isolé | A · Deux projections | B · Catalogue commun |
|---|---:|---:|
| Stockage PostgreSQL | 2 220 032 octets | 2 326 528 octets |
| Réconciliation complète, deux lecteurs déjà publiés | 629,3 ms | 568,4 ms |
| CPU de la réconciliation complète | 640,6 ms CPU | 546,9 ms CPU |
| Durée d’une vague d’import, moyenne | 33,1 ms | 32,1 ms |
| CPU d’une vague d’import, moyenne | 104,2 ms CPU | 83,3 ms CPU |
| Actualisation du lot, moyenne | 80,0 ms | 59,2 ms |
| CPU de l’actualisation pendant un contrôle Daily | 119,8 ms CPU | 52,1 ms CPU |
| Publication du lot Daily | 28,9 ms | 54,5 ms |
| Daily · SQL du catalogue complet | 6,878 ms | 6,872 ms |
| Daily · SQL du contrôle de révision | 0,457 ms | 0,540 ms |
| Daily · API du catalogue complet | 15,6 ms | 15,4 ms |
| Daily · API avec révision réutilisable | 3,00 ms | 2,95 ms |
| Daily · API avec révision pendant l’actualisation | 5,89 ms | 7,22 ms |
| Light V12 · SQL avec catalogue publié | 29,1 ms | 36,7 ms |
| Light V12 · API Edge avec catalogue publié | 716,3 ms | 663,9 ms |
| Light V12 · Lecture SQL pendant un import en attente, avec empreinte d’intégrité | 528,9 ms | 155,9 ms |

| Travaux observés | A | B |
|---|---:|---:|
| Appels au lecteur des offres V14, réconciliation complète | 158 | 87 |
| Entrées de file par vague d’import | 12 | 6 |
| Appels au lecteur des offres V14 par actualisation après import | 14 | 0 |
| Appels au lecteur des offres V14 par lecture Light V12 avant actualisation | 107 | 0 |

Le catalogue commun économise **71 appels aux offres** pendant la réconciliation complète et **25,9 %** du temps de rafraîchissement moyen après import. La comparaison de stockage montre **106 496 octets supplémentaires (+4,8 %)**. Le document Daily prêt à lire conserve une représentation spécialisée des champs communs pour maintenir un accès rapide.

Les temps de lecture Daily sont proches dans cette série. Les médianes de l’API complète sont de 14,6 ms en A et 16,3 ms en B. En revanche, la publication d’un nouveau lot Daily prend **28,9 ms** en A et **54,5 ms** en B. Le commit commun attend aussi le travail Light V12. Ce délai supplémentaire empêche de valider la non-régression de Daily pour un déploiement.

Les tailles incluent les relations, index, tables TOAST, files et séquences de chaque architecture. Les mesures portent sur le stockage PostgreSQL local, hors WAL et sauvegardes. Le stockage retenu après bascule exclut les tables de l’ancienne architecture conservées provisoirement pour un retour arrière.

Chaque vague d’import utilise quatre connexions et 1 800 avis. Le banc mesure trois vagues pour A et trois pour B, en alternant l’ordre. A lance ses deux rafraîchissements ensemble, B lance son worker unique. PostgreSQL compte séparément les appels au lecteur des offres V14 pendant les mises à jour et pendant les lectures en attente.

Pour Daily, l’API mesurée est le RPC du catalogue, en lecture complète puis avec une révision réutilisable. Pour Light V12, la mesure traverse le handler Edge de test et le catalogue. Le banc utilise les mêmes services, requêtes et rôles pour A et B.

## Équivalence

- **103 établissements** côté Light V12, **56 street food** côté Daily et **87 menus normalisés complets** sur le même instantané.
- **Trois repas Daily**, chacun à 120 candidats, et **sept recherches Light V12 C** ont donné exactement les mêmes présélections et requêtes IA en A et B.
- **Rapport seul** · 1 rapport préparé, 0 menu, 0 recalcul de note. La révision Daily est restée identique.
- **Prix seul** · 1 menu préparé, 0 rapport, 0 recalcul de note. Le prix Daily du test a changé. Le catalogue Light V12 a conservé son contenu et sa révision.
- **Pendant le rafraîchissement** · les six lectures à chaud Daily ont réutilisé la révision existante. Les lectures Light V12 avec des événements en attente correspondaient au catalogue publié ensuite.

Le contrôle porte sur les catalogues complets VI et FR, les versions initiales, les menus publiés, les permissions de lecture et la fraîcheur pendant les mises à jour. Les deux configurations sont comparées à la source directe après chaque import. Les tests appliquent aussi une invalidation de rapport, une modification de prix, une désactivation et une réactivation d’établissement.

Les moteurs existants ont préparé exactement les mêmes requêtes IA des deux côtés sur les cas rejoués. Le banc compare Daily avec Terra Low et Light V12 avec Terra Medium sans contacter le fournisseur. Les 36 tests ciblés Light V12 ont réussi.

## Limites

Les libellés de menus et les rapports proviennent de l’instantané figé. Les identifiants de plats du banc, les offres de prix et les écritures d’avis sont reconstruits pour permettre une comparaison reproductible. Les mesures ne couvrent ni la collecte externe, ni la cadence Cron hébergée, ni le CPU du compute Supabase. Le test des deux lecteurs a été exécuté avec des identités locales et des rôles réellement vérifiés par PostgREST.

Le comparatif se relance en ajoutant `common` au script natif, avec les mêmes entrées privées et binaires que le banc précédent. [Script de mesure](../../scripts/benchmark-light-v12-native.mjs) · [Résultats détaillés](catalogue-mutualise.json)
