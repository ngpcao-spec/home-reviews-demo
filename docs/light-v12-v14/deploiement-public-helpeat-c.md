# Helpeat · Light V12 C sur la version publique

## Déploiement

Le frontend public utilise Light V12 C dans **Đi ăn cùng nhau**. La recherche utilise GPT-6.1 Terra Medium, la présélection adaptative C, le catalogue commun et le format compact. L'accès reste réservé aux comptes Google déjà autorisés pour cette fonctionnalité. Le pilote conserve sa route et son espace de cache. Le moteur utilisé par HOME Reviews et Helpeat Daily gardent leurs versions déployées.

Supabase a refusé la création d'une fonction supplémentaire à cause du quota de fonctions. La route `restaurant-light-v12-test/public` a donc été ajoutée à la fonction pilote existante, déployée en version **8**. La route publique n'accepte que le client Helpeat et vérifie la session, le compte Google et l'autorisation Light V12. La fonction `restaurant-light-v12` appelée par HOME Reviews est restée en version **8**, avec la même empreinte de déploiement. `helpeat-daily` est restée en version **18**. [Routage Supabase Edge](https://supabase.com/docs/guides/functions/routing)

GitHub Pages a publié le commit `9c782b1`. Le contrôle de l'URL publique a confirmé le service worker `a6a5f5b77481dd19`, le même shell référencé par l'index et le worker, et le module qui appelle la route C. L'identité du manifeste reste `./`. [Exécution GitHub Actions](https://github.com/ngpcao-spec/helpeat/actions/runs/48576196291)

## Comportement

- La carte de chaque restaurant affiche les plats suggérés en français ou en vietnamien. Le serveur valide les références par rapport au menu du restaurant sélectionné et applique les règles de pertinence de la configuration C. La rubrique est omise quand le résultat ne contient aucun plat validé.
- Les réserves de la configuration C continuent d'être dédupliquées côté serveur. La présentation des informations de vigilance conserve le comportement validé de Helpeat.
- Le cache utilise le format de clé `retained-review-ratings-v1:compact_v1:menu-v14-c-2`, avec la demande et le contenu pertinent. Les réservations par utilisateur continuent d'éviter les appels en double. Les anciens résultats Light V12 dépourvus de références de plats ne sont pas réutilisés comme résultats C.
- Les deux lecteurs du catalogue commun restent actifs. La RPC a servi la projection, révision 6, avec **121 établissements** dans chacune des deux langues. La file Light V12 était vide au dernier contrôle. L'ancienne projection Daily et son Cron sont encore en service pendant la stabilisation.

## Contrôles sans IA payante

| Contrôle | Résultat |
|---|---|
| Serveur | **36 tests réussis**. Même requête au fournisseur pour les modes pilote C et public C avec fournisseur simulé. Terra Medium, validation des références aux plats et contrat historique vérifiés. |
| Frontend | **76 tests réussis** et build de production réussi. |
| Edge de production | Route publique **204** en prévalidation, **401** sans session et **403** pour un client HOME Reviews. Réponse pilote vérifiée séparément. |
| Mise à jour PWA | WebKit avec profils iPhone 13 et iPad, en vietnamien et en français. Service worker de l'ancienne version installé sur la même origine de test, puis mise à jour et rechargement via le bouton prévu. Identité du manifeste et session simulée préservées. Plats de deux restaurants affichés sans mélange. Aucun débordement horizontal. Les requêtes du test étaient simulées localement. |
| Périmètre de validation | Contrôle technique des données et du rendu. Les tests n'ont effectué aucune recherche IA payante ni essai sur un iPhone ou un iPad physique. |

## Retour arrière

1. Pour rétablir la recherche publique précédente, remettre `VITE_HELPEAT_OUTING_V12` à `production` dans le workflow Pages de Helpeat et republier. La PWA repasse par la route historique.
2. Pour un problème limité à la projection, `select private.helpeat_common_set_reader('outing',false)` fait revenir les lecteurs Light V12 C à la source directe. Daily conserve sa propre bascule.
3. La projection Daily historique reste disponible via `select private.helpeat_common_set_reader('daily',false)`. Aucune ancienne table n'a été supprimée.

[Helpeat public](https://ngpcao-spec.github.io/helpeat/) · [Mesures et preuves JSON](deploiement-public-helpeat-c-mesures.json)
