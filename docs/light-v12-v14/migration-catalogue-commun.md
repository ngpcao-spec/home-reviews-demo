# Helpeat · Plan de migration du catalogue commun

La bascule a été répétée sur PostgreSQL, PostgREST et Deno isolés. La vérification Supabase en lecture seule a retrouvé les huit prérequis SQL et le job Daily `helpeat-catalog-projection` actif toutes les deux minutes. La production utilise `pg_cron` 1.6.4 avec `cron.use_background_workers=off`. Le catalogue commun et la seconde projection Light V12 sont absents de la production. Aucun appel IA payant.

## Continuité de service et caches

Un seul job appelle `CALL private.helpeat_common_tick()` au premier niveau. La procédure publie les menus, les notes et le catalogue Daily, puis valide cette transaction. Elle traite ensuite les rapports dans une seconde transaction. Une erreur de données sur un lot déclenche une reprise par établissement afin de publier ses rapports valides. Le rapport en échec reste signalé dans la file avec son code SQLSTATE et un délai de reprise progressif, plafonné à 60 minutes. Les autres mises à jour du même établissement restent traitées. Light V12 conserve son accès à la source directe pendant l’incident. [Transactions dans les procédures PostgreSQL](https://www.postgresql.org/docs/17/plpgsql-transactions.html)

Daily et Light V12 ont deux compteurs de publication indépendants. La bascule Daily reprend son jeton existant après comparaison stricte des publications. Une modification de rapport seule conserve ce jeton. Une modification de prix seul invalide le catalogue Daily sans changer les clés de recommandation Light V12. Pour Light V12, la clé reste calculée dans `retained-review-ratings-v1:compact_v1:menu-v14-c-2` à partir de la demande et des données pertinentes. Un rapport pertinent l’actualise et un simple changement de source à contenu identique la préserve.

## Déroulé avant activation

1. **Préparer les références de la bascule.** Consigner les définitions SQL, les permissions, la révision Daily, la programmation du job existant et un état des deux catalogues. Générer le SQL additif avec le script de préparation et la migration Daily de référence `20261209003722_helpeat_catalog_projection.sql`. L’installation se fait en une transaction et initialise les deux lecteurs sur leurs sources actuelles. Elle n’installe aucune projection Light V12 séparée et ne programme aucun job. [Générateur SQL](../../scripts/prepare-helpeat-common-install.mjs)
2. **Installer et construire en parallèle des lecteurs actifs.** Après autorisation de l’installation, appliquer le script additif, vérifier que `daily_active` et `outing_active` valent `false`, puis exécuter `CALL private.helpeat_common_tick()` hors d’une transaction explicite. Garder les tables, les triggers et le job de projection Daily actuellement en service pendant la fenêtre de retour arrière.
3. **Vérifier le job hébergé avant de le faire servir les lecteurs.** Prévoir une session Cron dédiée, avec accès au schéma privé et droits d’exécution sur `helpeat_common_tick()` et `helpeat_common_refresh(boolean,integer,text)`. Configurer un `statement_timeout` de session inférieur à l’intervalle de deux minutes, par exemple 45 s à confirmer sur le service isolé. Programmer une commande contenant uniquement le `CALL`. Pendant la coexistence, utiliser les minutes impaires pour le job commun et conserver les minutes paires pour Daily. Vérifier le rôle, le délai effectif et la trace des deux transactions dans un job Cron hébergé isolé. [Supabase Cron](https://supabase.com/docs/guides/cron)
4. **Vérifier la construction avant la lecture.** Après un cycle normal, comparer le catalogue Daily à sa publication existante et à sa reconstruction, puis comparer Light V12 à sa source directe en FR et VI. Vérifier les établissements actifs, les menus et la file par composant. Les commandes de bascule refont ces contrôles et refusent d’activer un lecteur si sa publication est incomplète ou diverge. Le test porte sur le contenu et la révision, avec une demande à chaud répétée pour confirmer la réutilisation du cache.
5. **Basculer Light V12 C sur le canal pilote.** Raccorder le canal C à la RPC serveur `public.helpeat_outing_catalog(text)` via `RESTAURANT_LIGHT_V12_TEST_COMMON_CATALOGUE=true`, puis utiliser `select private.helpeat_common_set_reader('outing',true)`. Vérifier les réponses FR et VI et le cache dans ce canal. La RPC conserve la source directe tant que le flag est éteint.
6. **Basculer Daily séparément.** Lorsque les deux publications Daily sont à jour et égales, exécuter `select private.helpeat_common_set_reader('daily',true)`. Tester le catalogue par révision connue et vérifier qu’un nouvel import fait progresser Daily indépendamment des rapports. Conserver l’ancien job Daily jusqu’à la fin de la fenêtre de retour arrière. Arrêter ce job uniquement une fois la stabilisation et le retrait de cette fenêtre validés.

## Retours arrière indépendants

| Fonctionnalité | Commande opérateur | Effet |
|---|---|---|
| Light V12 | `select private.helpeat_common_set_reader('outing',false)` | Revient à la source directe avec la même clé à contenu identique. Le retour reste possible pendant qu’un worker tient le verrou de publication. |
| Daily | `select private.helpeat_common_set_reader('daily',false)` | Réutilise l’ancienne projection, avec rattrapage si sa file est en retard. Le jeton Daily avance en cas de divergence de publication pour éviter de servir un ancien cache sous le même identifiant. |

Si l’ancien job Daily a déjà été arrêté, le réactiver avant de prolonger le mode de retour arrière. Le worker commun peut continuer pour l’autre fonctionnalité. Une réactivation repasse par la comparaison de parité du lecteur concerné.

## Derniers tests isolés

| Contrôle | Résultat sur le banc isolé |
|---|---|
| Construction avant bascule | 742,964 ms pour 103 établissements, dont 56 street food, et 87 menus normalisés dans l’instantané. File vide après construction. Les deux lecteurs utilisaient leurs sources d’origine pendant la construction. |
| Équivalence des lecteurs | Catalogue Daily identique à l’ancien. Catalogue Light V12 identique à la source directe en français et en vietnamien. Présélection identique sur les trois repas Daily et les sept scénarios Light V12 C. |
| Erreurs des rapports | Quatre publications Daily validées pendant les essais d’erreur. Un rapport invalide est passé en reprise isolée et a été rétabli après correction. Les rapports valides ont continué à être publiés. Une erreur SQL non interceptée et une interruption réelle par `statement_timeout` ont chacune laissé la publication Daily validée. |
| Indépendance des caches | Jeton Daily réutilisé à la bascule. Un changement de rapport seul préserve ce jeton. Un changement de prix seul préserve la clé Light V12. Le gestionnaire Edge Light V12 a relu un résultat de test en cache avec la même clé que sur la source directe. |
| Retours arrière | Light V12 est revenu à la source directe en 10,017 ms avec le verrou de publication détenu par le worker. Daily a repris son ancienne projection avec rattrapage en 140,803 ms. Chaque retour a laissé l’autre lecteur sur sa source active. |
| Autorisations | Le rôle Cron délégué a exécuté la procédure sans accès direct aux tables. La RPC Light V12 a refusé le rôle `authenticated`. |
| Non-régression technique | 36 tests ciblés réussis et contrôle de types Deno réussi. Aucun appel au fournisseur d’IA. |

Les durées sont celles du banc local sur l’instantané figé. Les contrôles de rôle et de délai doivent être répétés dans la session Cron hébergée, avec la même commande et le même rôle que ceux prévus pour la bascule.

Daily conserve Terra Low. Le canal Light V12 conserve Terra Medium, la configuration C et ses menus complets. La session de job Supabase Cron hébergée et la parité avec le catalogue vivant restent à vérifier selon les étapes 3 et 4 avant l’activation. [Résultats techniques](migration-catalogue-commun-tests.json)
