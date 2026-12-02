# Audit Light V12 et essai d’un format compact

Le format `compact_v1` réduit de **24,46 à 25,79 %** les tokens estimés sur les trois recherches figées. Les 20 candidats, leur ordre, les menus et chaque observation transmise par la référence sont conservés. La pertinence des classements et le temps de réponse restent à mesurer avec Terra High.

## 1. Référence déployée et télémétrie

La fonction Supabase `restaurant-light-v12` était à la **version Edge 5**. Les quatre fichiers centraux récupérés de l’Edge Function (point d’entrée, adaptateur Edge, handler, présélection et sérialisation) concordent avec le commit `3451407`, après normalisation des fins de ligne. [Révision de référence](https://github.com/ngpcao-spec/home-reviews-demo/tree/3451407264fcbbd5ec197c0b1e1d61f8b5e7c812/supabase/functions) · [Journaux Supabase](https://supabase.com/dashboard/project/ihuztjkblywzjdruusdj/logs)

| Recherche du 2 décembre 2026 (heure du Vietnam) | Candidats | Rapports | Entrée | Sortie | Raisonnement inclus en sortie | IA | Total serveur | Coût estimé |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Hải sản tươi, 17 h 50 | 20 | 18 | 25 800 | 2 170 | 1 346 | 59,412 s | 62,217 s | 0,04309925 USD |
| Hải sản tươi, 19 h 29 | 20 | 18 | 25 800 | 2 145 | 972 | 52,352 s | 55,845 s | 0,04297425 USD |

Les deux passages ont renvoyé 10 restaurants avec GPT-6.1 Terra High. Les 25 800 tokens par appel sont mesurés par le fournisseur. La ventilation par champ ci-dessous est une mesure locale sur des données représentatives. Les journaux de production conservent les métriques agrégées et la présélection, et le payload exact de 19 h 29 est indisponible.

## 2. Mesures sans IA

Les trois comparaisons utilisent le même instantané HOME Reviews du **30 novembre 2026 à 17 h 02** (77 établissements, 1 665 termes culinaires). Pour chaque paire, le point de référence à Nha Trang, la visite simulée du 2 décembre à 19 h 29, la langue vietnamienne et le groupe de deux personnes sont identiques. Le scénario Hải sản tươi retrouve **15 des 20** établissements de la production et le même nombre de rapports. Le script compare les formats sur une présélection unique par scénario.

| Catégorie | Hải sản tươi | Bánh mì | Pizza |
|---|---:|---:|---:|
| Prompt système | 363 → 363 | 363 → 363 | 363 → 363 |
| Menus et spécialités | 8 096 → 7 738 | 7 483 → 7 184 | 8 686 → 8 472 |
| Horaires | 3 370 → 261 | 3 433 → 262 | 3 370 → 261 |
| Scores | 864 → 466 | 816 → 440 | 960 → 518 |
| Caractéristiques et souhaits | 5 102 → 2 313 | 4 980 → 2 278 | 5 717 → 2 577 |
| Rapports positifs | 5 343 → 4 930 | 5 081 → 4 694 | 5 859 → 5 404 |
| Rapports négatifs | 3 342 → 3 024 | 3 124 → 2 822 | 3 838 → 3 478 |
| Autres métadonnées et dictionnaire commun | 1 400 → 1 715 | 1 371 → 1 680 | 1 466 → 1 733 |
| Schéma de réponse | 211 → 211 | 211 → 211 | 211 → 211 |
| Total | 28 091 → 21 021 | 26 862 → 19 934 | 30 470 → 23 017 |
| Taille du JSON en octets | 97 906 → 67 870 | 94 409 → 65 061 | 106 663 → 74 512 |
| Taille de la requête HTTP en octets | 108 804 → 74 470 | 105 121 → 71 567 | 118 121 → 81 382 |

Les cellules indiquent **V5 → compact**. Le script compte localement le prompt, le JSON et le schéma structuré avec `o200k_base` (`js-tiktoken` 1.0.21). Chaque groupe JSON se mesure par la différence de tokens après son retrait, dans l’ordre du tableau. Cette méthode répartit les interactions de tokenisation entre groupes et permet de retrouver exactement le total local. Le dictionnaire de libellés partagé et sa légende entrent dans les métadonnées. Le cadrage interne du fournisseur peut ajouter des tokens.

| Scénario | Candidats | Rapports | Principales + alternatives | Tokens économisés | Réduction |
|---|---:|---:|---:|---:|---:|
| Hải sản tươi | 20 | 18 | 7 + 3 | 7 070 | 25,17 % |
| Bánh mì | 20 | 17 | 6 + 4 | 6 928 | 25,79 % |
| Pizza | 20 | 20 | 3 + 7 | 7 453 | 24,46 % |

Les répartitions 6 + 4 et 3 + 7 relèvent déjà de la règle V12 quand sept correspondances principales sont indisponibles. Les horaires hebdomadaires représentaient environ **3 400 tokens** par recherche. Les caractéristiques répétaient aussi les mêmes clés pour chaque établissement. Les menus restent volumineux, car la plupart de leurs noms sont uniques.

## 3. Contrat compact et contrôles de conservation

- Les horaires sont calculés côté serveur à la date et à l’heure de visite. `o` indique l’état et `w` transmet les plages couvrant effectivement la visite. Un intervalle à cheval sur minuit est exprimé relativement au jour local de visite. Les horaires inconnus restent inconnus. Les cartes gardent les horaires complets.
- Les scores de l’IA sont arrondis à deux décimales. Les scores exacts restent dans la présélection, les cartes et l’empreinte de cache. Le score garde son échelle sur 6.
- Les noms répétés de plats, de spécialités et de catégories sont référencés par un dictionnaire commun. Les libellés uniques, les synonymes résolus par le moteur et la demande libre gardent leur rôle. Un essai lexical sur l’expression entière aurait gardé respectivement **0 sur 751**, **9 sur 723** et **11 sur 801** entrées de menu. Ce filtre ferait perdre des variantes et des indices sémantiques, donc le format testé conserve tous les noms disponibles.
- Les caractéristiques vérifiées et celles attribuées à des avis restent séparées. Les valeurs vraies, fausses, contradictoires et absentes sont distinguées. Les souhaits satisfaits, inconnus et non satisfaits restent distincts.
- Les observations positives et négatives sont réencodées en triplets `[catégorie, texte, nombre d’avis]`. Les tests comparent chaque texte, son nombre exact ou inconnu, et la date et la fraîcheur du rapport. Les **185 réserves** testées ont toutes été retrouvées. La catégorie prix reste exclue de l’entrée par la règle V12 existante.

L’entrée réduit les répétitions de structure. Le schéma de sortie, les validations d’identifiants et de groupes, le modèle, l’effort High et la limite de sortie de 6 000 tokens restent ceux de V5. Les gains de latence et de coût en sortie se mesureront lors de l’essai réel.

### Justifications

Une option indépendante ajoute **38 tokens d’instruction** pour demander une seule phrase personnalisée, éviter de répéter le score, la distance et les horaires déjà affichés, et conserver les réserves et incertitudes dans leurs champs dédiés. Laisser cette option désactivée pendant le premier A/B isole l’effet du format. Le serveur calcule déjà la distance, l’ouverture, la note et le groupe de chaque établissement.

## 4. Cache des recherches de 17 h 50 et 19 h 29

- **Vérifié en production.** Même compte, mêmes 20 candidats dans le même ordre, 18 rapports, même espace `dated-reports-v3`, deux empreintes distinctes et deux résultats IA. Supabase garde une réponse 12 heures pour le couple compte et empreinte exacte. Les deux appels ont également indiqué zéro token lu dans le cache OpenAI et 25 797 écrits avec une durée de 30 minutes. Les débuts sont séparés de **1 h 39 min 16 s**.
- **Reproduit hors ligne.** Avec « Bây giờ », la clé comprend la tranche horaire du repas. Elle reste identique entre 17 h 50 et 17 h 52 si le reste est stable, puis change entre les tranches **17 h 45** et **19 h 15**, même en figeant la liste et la source. Le mode « prochain repas » peut lui aussi changer l’instant calculé après l’heure du repas.
- **Limite de l’audit.** La demande brute, le mode de visite, les coordonnées, la zone, les exclusions et le détail des rapports et horaires au moment des appels ne sont pas archivés dans le journal. L’heure de visite est une cause plausible reproduite. Les deux empreintes seules ne permettent pas d’isoler le champ effectivement différent.
- **Compatibilité de `compact_v1`.** La clé conserve les critères, la zone et le point GPS, les exclusions, les candidats ordonnés, la fenêtre visitée, le modèle et les données pertinentes des restaurants et des rapports. L’empreinte garde aussi les scores exacts. Une fermeture à l’heure choisie reste filtrée avant l’appel. Le format utilise un espace de cache de test distinct.

## 5. Protocole Terra High et budget avant autorisation

Proposition de **6 appels maximum**, sans relance automatique. Trois scénarios figés, chacun avec deux requêtes jumelles. A utilise le format V5 et B utilise `compact_v1`. Le modèle, l’effort, le prompt système, le schéma de réponse et l’ordre des candidats sont identiques. Utiliser un environnement de test privé et hors cache de résultats des applications. Archiver les requêtes en accès restreint, puis comparer les réponses anonymisées.

Pour chaque paire, relever les tokens d’entrée, de sortie et de raisonnement, les écritures et lectures du cache fournisseur, la latence et le coût. Examiner manuellement la correspondance au souhait, les contradictions attestées, le traitement d’un avis isolé, la prudence sur les horaires et équipements, la pertinence des alternatives et la personnalisation des raisons. Une différence de classement est acceptable si les deux sélections sont justifiées. Une réserve importante oubliée, un fait inventé ou la confusion entre une variante et un plat justifient de corriger le format avant tout déploiement.

Aux tarifs Standard Terra (1 USD/M tokens d’entrée, 1,25 USD/M pour les écritures de cache 30 min et 5 USD/M en sortie), les six essais représentent **0,25184 USD** avec 2 170 tokens de sortie par appel et des écritures sur toute l’entrée. Prévoir **0,38 USD** pour le cas prudent avec sortie jusqu’à 6 000 tokens et 3 % de marge sur l’entrée. Le raisonnement est compté dans la sortie. Une seconde phase facultative consacrée aux justifications courtes nécessiterait trois appels séparés et un budget indicatif de 0,11 à 0,18 USD. [Tarifs OpenAI](https://developers.openai.com/api/docs/pricing)

## 6. Reproduction et état

Exécution locale avec Node 24 et les dépendances du dépôt.

```powershell
$snapshot = Join-Path $env:TEMP 'helpeat-light-v12-corpus-audit/snapshot-1657.json'
node scripts/audit-light-v12-compact.ts $snapshot
npx vitest run tests/unit/restaurant-light-v12.test.ts tests/unit/restaurant-light-v12-sql.test.ts --maxWorkers=1
```

Les **18 tests ciblés**, le build et la vérification de types Deno des deux points d’entrée Edge ont réussi. [Données comparatives](./resultats.json) contient les mesures et la télémétrie agrégée. L’instantané brut, les identifiants, les textes des rapports et les coordonnées de production sont conservés hors de la branche. Le script reproduit la section locale avec l’instantané autorisé.

Sur cette branche de test, seule l’Edge Function suffixée `-test` peut sélectionner le format avec `RESTAURANT_LIGHT_V12_TEST_INPUT_FORMAT=compact_v1`. L’option de justification courte est indépendante (`RESTAURANT_LIGHT_V12_TEST_CONCISE_REASON=true`). La branche est prête pour la revue, sans déploiement Supabase ni GitHub Pages. Aucun appel IA n’a été effectué pour cet audit.
