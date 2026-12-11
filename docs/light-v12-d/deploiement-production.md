# Helpeat · Mise en production de Light V12 D

La recherche publique de restaurants dans **Đi ăn cùng nhau** utilise Light V12 D, commit `b27db51908aa24e35cc9ef05002820f66b9505d7`, déployé en **version Edge 10** de `restaurant-light-v12-test`. Le frontend publié appelle la route existante `/restaurant-light-v12-test/public`. La connexion Google et les autorisations de recherche existantes continuent de s’appliquer. [Helpeat](https://ngpcao-spec.github.io/helpeat/)

| Périmètre | État vérifié |
| --- | --- |
| Recherche publique Helpeat | D, GPT-6.1 Terra Medium, cache `retained-review-ratings-v1:compact_v1:menu-v14-d-3` |
| Route pilote Light V12 | C, cache `retained-review-ratings-v1:compact_v1:menu-v14-c-3` |
| Recommandations quotidiennes | `helpeat-daily` v18, empreinte `605d99a09e53ac54c8e2b2e07acaa086bdf0de9bfc323baed171a43e859f50c1`, lecteur Daily actif |
| Recherche HOME Reviews | `restaurant-light-v12` v8, empreinte `183bf5a7a60890c55980d5ffa0bbd9bb72bb4650e30d57954a2734d9aff165f2` |

## Données et sécurité

La migration `20261211054219` ajoute une publication privée des preuves D. La route lit le catalogue commun, avec ses scores et rapports, puis utilise les preuves compilées de la langue demandée. Les publications de menu et associations actives font partie de leur clé de fraîcheur. Les fonctions de publication sont réservées à `service_role`. La table privée est sous RLS. Les empreintes des fonctions du catalogue commun et du Cron sont identiques avant et après le déploiement.

Après la bascule, **FR et VI** lisent la projection commune **révision 6**, avec **121 établissements**, une publication D couvrant les 121 et **103 publications de menu V14 associées** dans chaque langue. Les deux lectures réutilisent leurs preuves déjà compilées. La file commune est vide au contrôle final.

Le premier préchauffage avait atteint la limite de ressources Edge. La compilation optimisée produit la même empreinte sur l’instantané de référence, avec 640 ms de CPU local contre 1 922 ms avant optimisation. Les préchauffages réels FR et VI ont ensuite abouti et leurs lectures suivantes ont réutilisé la publication. La route de préchauffage temporaire a été remise en état désactivé. [Limites Supabase Edge Functions](https://supabase.com/docs/guides/functions/limits)

## Contrôles réalisés

- **81 tests réussis**, dont les 79 demandés et deux contrôles supplémentaires sur la publication D. Les deux points d’entrée Edge et le bundle de restauration C passent le contrôle de types Deno.
- À partir des données réelles, la présélection de **Tôm nướng** conserve Green Home et Goen en français et en vietnamien. Les plats de homard et de crevettes-mantes sont écartés pour cette demande. Le contrôle des fruits de mer confirme la spécialisation distincte. Le modèle et le niveau de raisonnement ont été vérifiés par construction locale du corps de requête.
- La route publique renvoie **204** en prévalidation, **401** pour un accès ou une lecture des zones sans session et **403** pour l’origine étrangère ou le client HOME Reviews. Le pilote annonce toujours sa version de cache C.
- La fenêtre de contrôle après activation contient six événements Edge filtrés, sans marqueur d’erreur ni réponse 5xx. Le journal des recherches D contient zéro envoi IA dans cette fenêtre. La première recherche authentifiée en conditions d’utilisation relève de l’essai manuel.

## Retour rapide à C

La sauvegarde de la version Edge **9** comprend les 25 fichiers du bundle actif avant la bascule, avec l’empreinte `e86548bf500d5a6ad50e329e7fc5b8173bf73ce9b34e05b19ecdcd80330b58ed`. Chaque fichier correspond au commit `d1de16c`, conservé par le tag local `rollback-helpeat-light-v12-c-prod-v9`. Le dossier de restauration contient aussi les dépendances de type du commit.

Depuis le worktree `home-restaurant-v12`, republier uniquement la fonction de la recherche de restaurants avec le dossier C préparé.

```powershell
./node_modules/.bin/supabase.cmd functions deploy restaurant-light-v12-test --project-ref ihuztjkblywzjdruusdj --use-api --no-verify-jwt --workdir supabase/.temp/rollback-helpeat-c-v9-source
```

Après la restauration, contrôler que `OPTIONS /functions/v1/restaurant-light-v12-test/public` renvoie **204** et l’en-tête `X-Helpeat-Cache-Version` à **`retained-review-ratings-v1:compact_v1:menu-v14-c-3`**. La restauration s’effectue avec le seul bundle Edge C. Les publications D restent isolées dans leur table privée. [Commande de déploiement Supabase](https://supabase.com/docs/guides/functions/deploy)
