# Helpeat — Qualification finale du catalogue Storage

**Recette fonctionnelle réussie sur Helpeat-Test.** La bascule à l’heure réelle est programmée le **24 décembre 2026 à 00 h 00 au Vietnam**, soit le 23 décembre à 17 h 00 UTC. Les lectures de recette et leur contrôle sont programmés jusqu’à 00 h 08. Le résultat à l’heure réelle reste à constater. [Stabilisation validée avec 663 recherches](https://github.com/ngpcao-spec/home-reviews-demo/blob/5f8d4abf8cbf1544a90239465ddb9f5b7603bca3/docs/audits/helpeat-storage-edge-2026-12-22.md)

## Vérifications effectuées

| Contrôle | Résultat |
|---|---|
| Tests serveur | 155 réussis |
| Tests PWA au commit `ddfce07` | 117 réussis |
| Parcours mobile de recette | Six contrôles réussis sous Chromium au format iPhone 13, six sous WebKit au format iPad Pro 11 |
| Carte | Style Liberty et tuiles chargés, marqueurs conformes à la liste, fiche et URL d’itinéraire vérifiées |
| Recherche supplémentaire | Deux extensions à la suite des premiers résultats, identifiants et Google Place ID cumulés, publication et heure conservées |
| Horaires et GPS | Dîner à 19 h, heure personnalisée à 04 h 30, position autorisée et recentrage, refus GPS et retour à la sélection de zone |
| Retraits | Désactivation, retrait d’accès et invalidation du plat `GRILLED PRAWNS` appliqués immédiatement derrière le cache, puis copie restaurée |
| Nettoyage borné | Cinq objets de recette supprimés via l’API Storage par lots de deux, deux, un, puis zéro. Le fragment référencé est resté disponible |
| Bascule positive avancée dans le temps | Transaction de répétition annulée après la bascule et la vérification des 1 000 fiches par langue |
| Conservation de la dernière publication valide | Fragment manquant injecté dans une transaction annulée sur Helpeat-Test. La bascule a été refusée et la publication active conservée |

La recette navigateur a utilisé le code PWA existant, une session Google de test simulée et le lecteur Storage hébergé. Le moteur a préparé de véritables réponses du parcours E à partir de choix Terra simulés. Les appareils physiques et la connexion Google réelle restent hors de ces mesures. Les essais ont ciblé les comportements fonctionnels, avec zéro appel Terra payant. [Mesures de préparation](helpeat-storage-finale-2026-12-22-preparation.json)

## Bascule isolée du 24 décembre

Le test utilise la copie de 1 000 établissements dans `helpeat_qualification_abcd`. La publication précédente est `a34226b0-c72b-4b78-a235-33f9d51c0bd3`. La candidate est `2c02ed97-52f6-45e7-bbbe-37d53a48d297`. Le jeu de la nuit vise la réutilisation intégrale du manifeste existant, soit 68 objets distincts, et quatre tranches de 500 lignes FR/VI. Une interruption entre deux tranches laisse les lignes déjà préparées en place. L’ultime passage avant minuit sert de reprise si nécessaire.

Supabase exécute la préparation des références, la bascule et les recherches HTTP de contrôle. Une répétition a obtenu HTTP 200 par `pg_net` avec le jeton propre à cette recette. Les recherches planifiées avant et après la bascule vérifient la nouvelle publication en FR et VI ainsi qu’une continuation sur l’ancienne publication avec ses exclusions. Les quatre commandes Cron de la recette du 23 décembre conservent leurs empreintes initiales. Le jeton du 24 décembre est distinct de celui que la première recette peut révoquer. La lecture et la publication du bilan sont programmées à 00 h 12 au Vietnam. [Supabase Cron](https://supabase.com/docs/guides/cron) · [Suppression des objets via Storage](https://supabase.com/docs/guides/storage/management/delete-objects)

## Déploiement progressif et retour arrière préparés

1. Garder `HELPEAT_OUTING_FAST_READ=false` au début du déploiement autorisé. Relever la révision Edge active, les paramètres du lecteur, les pointeurs de publication et les définitions des tâches Helpeat dédiées. Garder E Medium et Terra Medium sur la recherche publique.
2. Préparer le catalogue initial dans le bucket privé. Construire la première version complète et une seconde version compatible avec le même identifiant FR/VI par version, vérifier les fichiers et les contrôles d’accès, puis conserver les deux versions. Séparer cette étape de l’activation du lecteur.
3. Faire exécuter la capture et la compilation par le conteneur `nightly-storage` dans un environnement hébergé. Le plan Cloud Run est à Singapour, avec fermeture à 23 h 46 au Vietnam. Supabase effectue ensuite la transaction de bascule à minuit. Le test du 24 décembre utilise le Cron hébergé existant pour la réutilisation des fragments. Le déploiement du conteneur de compilation nationale reste à autoriser. [Cloud Run Jobs et Cloud Scheduler](https://docs.cloud.google.com/run/docs/execute/jobs-on-schedule)
4. Après une bascule réelle conforme et validation utilisateur, ouvrir le lecteur Storage à un périmètre pilote. Vérifier les nouveaux parcours et les sessions commencées avant minuit. Étendre ensuite le périmètre en conservant le réglage E Medium.
5. En cas de problème du nouveau lecteur, remettre `HELPEAT_OUTING_FAST_READ=false` pour rétablir le lecteur public de la révision précédente. En cas de préparation incomplète, la transaction conserve le dernier catalogue valide. Garder la publication active, son secours, les objets nécessaires aux sessions encore autorisées et la version réservée au rollback. Le nettoyage retire uniquement les objets qui ont perdu toutes ces références, en lots courts via l’API Storage.

L’image du programme de maintenance a été construite sur le standard Linux hébergé par GitHub. Ses deux modes de simulation, `preview` et `nightly-storage`, ont réussi dans le conteneur sans réseau ni identifiants. La préparation hébergée utilisera un compte de service et des secrets gérés côté serveur. Aucun service Cloud Run ni Scheduler payant n’a été créé. Le budget cumulé est estimé à **6,74 USD HT au maximum**, réserve de 0,10 USD incluse depuis les 6,64 USD annoncés, sous le plafond de 10 USD HT. La recette s’exécute sur Helpeat-Test. La publication à minuit et la mise en production sont deux décisions distinctes. [Validation de l’image sur GitHub Actions](https://github.com/ngpcao-spec/home-reviews-demo/actions/runs/50931248254) · [Tarification GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
