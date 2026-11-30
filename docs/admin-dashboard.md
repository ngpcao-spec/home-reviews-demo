# Administration HOME Reviews

Le tableau de bord est accessible dans « Plus → Administration »
(`/plus/administration`) après identification. Il couvre les fiches actives,
les menus Rainminer, la file et l'historique des tâches, et les suggestions
quotidiennes Helpeat. Les associations de restaurants, les menus enregistrés
et les décisions manuelles restent dans leurs circuits existants.

## Déploiement des deux dépôts

1. Appliquer dans le projet Supabase partagé la migration Helpeat
   `20261130004606_helpeat_recommendation_statistics.sql`, puis la migration
   HOME Reviews `20261130004607_home_reviews_admin_dashboard.sql`.
2. Autoriser les comptes opérateurs individuellement : un opérateur de la base
   ajoute l'UUID Auth vérifié à `private.home_reviews_platform_admins`. Aucune
   ligne n'est créée par les migrations. Pour retirer l'accès, supprimer la
   ligne correspondante. Être propriétaire, administrateur ou gestionnaire
   d'une organisation ne donne pas accès à cette page globale.
3. Publier les deux clients. Les cartes affichées dans le client Helpeat mis à
   jour alimentent les statistiques. Sans nouveau client ou sans affichage
   observé, l'onglet n'affiche aucun historique reconstruit.
4. Vérifier l'accès avec un opérateur et avec un compte ordinaire. Avec un
   compte de contrôle, afficher les cartes Helpeat, rafraîchir la page, puis
   prévoir et confirmer un plat. Vérifier les compteurs sur la date d'affichage
   au Vietnam, sans déclencher de collecte Rainminer pour cette vérification.

En cas de retour arrière, les clients précédents peuvent être republiés sans
supprimer les données enregistrées. HOME peut aussi retirer l'accès de tous
les opérateurs en vidant la liste dédiée. Revenir au client Helpeat précédent
interrompt les nouvelles impressions; les comptes et le journal restent
accessibles.

## Interpréter les données et utiliser la file

- Une proposition correspond à une carte quotidienne Helpeat visible sur
  l'écran. Un même plat dans un même restaurant compte une fois par compte et
  par date/créneau ciblés. Une sélection correspond à l'enregistrement depuis
  la suggestion. Le repas confirmé est lu dans le journal lié; remplacer le
  plat ou effacer le repas retire la confirmation. Les statistiques utilisent la
  date d'affichage, même si le créneau suggéré est le lendemain. Le filtre
  « jamais proposés » compare la période mesurée au catalogue actuel.
- Les montants de la vue d'ensemble sont les coûts Apify enregistrés des
  collectes terminées depuis le début du mois au Vietnam. Le stockage des
  réponses de classement contient des décomptes de tokens, sans montant
  facturé. Le tableau sépare les coûts connus des coûts inconnus.
- « Récupérer le menu » demande une confirmation explicite et utilise la
  file Rainminer, ses plafonds et sa déduplication pour la fiche choisie.
  « Classer le menu enregistré » utilise le menu non vide sélectionné, même
  s'il a été collecté avant l'activation. Le circuit v12 réutilise son cache
  et préserve les décisions manuelles. La date d'activation continue de
  protéger toutes les admissions automatiques.
- Une collecte peut être annulée depuis le tableau de bord uniquement tant
  qu'elle attend dans la file, qu'aucun lancement fournisseur n'a été tenté et
  qu'aucune autre fiche ne partage cette demande. Un traitement en cours ou
  au résultat incertain doit être vérifié auprès d'Apify. Les demandes de
  classement et d'annulation sont visibles dans l'historique d'administration.

## Vérification locale

Les tests SQL utilisent une base PGlite isolée. Le test
`tests/unit/admin-shared-schema.test.ts` applique les deux migrations dans
la même base et vérifie les droits. Définir `HELPEAT_E2E_ROOT` avec le chemin
du checkout Helpeat. Dans le dossier HOME Reviews, exécuter
`npm run test -- tests/unit/admin-shared-schema.test.ts tests/unit/menu-dish-ai.test.ts`.

Pour Playwright, définir `VITE_ROUTER_MODE=hash`, `VITE_DEMO_MODE=false`,
`VITE_SUPABASE_URL=https://auth-fixture.supabase.co` et
`VITE_SUPABASE_ANON_KEY=fixture-key`, puis lancer
`npx playwright test tests/e2e/admin-mobile.spec.ts tests/e2e/helpeat-recommendation-mobile.spec.ts --project=iphone-14`.
Ces trois parcours utilisent les clients applicatifs et des réponses
Supabase simulées. Les tests PGlite vérifient séparément les fonctions SQL,
la déduplication et les changements apportés au journal.
