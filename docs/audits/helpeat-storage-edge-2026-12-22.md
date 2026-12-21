# Helpeat — Stabilisation de Storage et Edge

Vagues de mesure du 22 décembre 2026, de 06 h 19 à 06 h 26 au Vietnam. Environnement hébergé Helpeat-Test Micro en `ap-southeast-1`. Candidat serveur `1753ab10872ade40d7524e87359fc1c5e40feeed`. [Rapport de référence au commit 021cbd7](https://github.com/ngpcao-spec/home-reviews-demo/blob/021cbd775a74601f7124c97daa4715194a659465/docs/audits/helpeat-catalogue-regional-v2-2026-12-22.md)

**Résultat.** 663 recherches hébergées réussies, aucune en erreur. Les trois paliers ont réussi sur instance neuve et après amorçage du cache. Le P95 reste élevé à 5 000 restaurants et 50 recherches simultanées, jusqu’à 7,51 s à froid et 5,49 s après amorçage. La production attend la validation utilisateur. [Mesures JSON](helpeat-storage-edge-2026-12-22-mesures.json)

## Origine des 65 HTTP 546

- Les 65 identifiants de requête rejoignent sept arrêts `CPUTime`. Le temps CPU de ces workers se situe entre 2 001 et 2 774 ms. Les 65 requêtes étaient en mode bypass forcé. La variante Storage représentait 42 erreurs et l’autre variante historique 23. Les journaux ne contiennent aucune annulation SQL `57014` sur ces vagues. [Télémétrie](helpeat-storage-edge-2026-12-22-telemetrie.json)
- Le bypass téléchargeait et décompressait les mêmes fragments pour chaque recherche. Pour la lecture Storage historique à 5 000 restaurants et 10 recherches, les traces réussies indiquent un P95 client de 2,87 s, une médiane SQL de 0,97 s, environ 1,20 s de téléchargements cumulés, 0,32 s de décompression et 0,16 s de présélection. Les traces par étape des réponses interrompues ne sont pas revenues. La répartition par étape s’appuie sur les réponses réussies et sur le diagnostic instrumenté ci-dessous. [Rapport de référence](https://github.com/ngpcao-spec/home-reviews-demo/blob/021cbd775a74601f7124c97daa4715194a659465/docs/audits/helpeat-catalogue-regional-v2-2026-12-22.md)
- Le lecteur partage par empreinte les téléchargements et les décompressions en cours dans un worker. Le cache pondéré est limité à 40 Mio et 72 fragments. Les opérations simultanées sont limitées à quatre, avec un budget pondéré de 16 Mio en cours et une file bornée. Les fiches détaillées utilisent un index d’offsets et seules les fiches retenues sont désérialisées. Le contrôle végétarien est calculé lorsqu’il intervient dans la demande. La limite de 20 candidats et toutes les preuves restent préservées.

## Résultats hébergés

Les latences du tableau sont mesurées depuis le client. Chaque plage couvre les observations des répétitions du palier. Les vagues à froid ont été lancées sur de nouveaux déploiements de la fonction privée, avec un cache vide et la mutualisation active. Après amorçage, Supabase peut répartir une vague entre instances déjà chargées et instances neuves. Une vague étiquetée « warm » à 5 000 / 25 a effectivement démarré sur des instances neuves. Elle a été complétée par deux vagues avec hits dès le début de la requête. Le JSON indique le nombre de hits à l’arrivée pour chaque vague. [Mesures JSON](helpeat-storage-edge-2026-12-22-mesures.json)

| Restaurants | Recherches simultanées | Réussite par vague | P50 froid | P95 froid | P50 après amorçage | P95 après amorçage | Maximum observé |
|---:|---:|---|---:|---:|---:|---:|---:|
| 1 000 | 50 | 50/50 | 2,95–3,22 s | 3,15–3,48 s | 1,64–1,81 s | 1,78–1,93 s | 3,49 s |
| 5 000 | 25 | 25/25 | 5,34–6,15 s | 5,39–6,17 s | 2,90–3,75 s | 3,49–3,80 s | 6,20 s |
| 5 000 | 50 | 50/50 | 6,10–6,90 s | 7,50–7,51 s | 4,49–4,51 s | 5,27–5,49 s | 7,515 s |

Deux appels sans jeton ont obtenu le HTTP 401 attendu et sont comptés à part. Les trois modes ont été distingués. Le bypass a été limité à une requête individuelle par volume. Il a répondu en 0,562 s à 1 000 restaurants et 0,808 s à 5 000. Ce sont des mesures ponctuelles sur un worker déjà lancé. [Mesures JSON](helpeat-storage-edge-2026-12-22-mesures.json)

## Coût des étapes Edge

Le diagnostic individuel bypass à 5 000 restaurants fournit une mesure complète des opérations. Les téléchargements s’exécutent en parallèle et les durées ci-dessous ne s’additionnent donc pas au temps de réponse de 808 ms.

| Étape | Observation |
|---|---:|
| Téléchargement Storage, 9 GET, 1 547 561 octets | 689,0 ms cumulés, dont 680,7 ms jusqu’aux en-têtes et 8,2 ms pour les corps |
| Décompression des fragments | 20,6 ms cumulés |
| Décodage UTF‑8 des documents d’index | 13,3 ms |
| Désérialisation JSON des index | 71,0 ms |
| Repérage des fiches et désérialisation des 20 fiches retenues | 7,2 ms et 1,8 ms |
| Allocations des tampons de décompression | 11,45 Mo alloués, 0,84 ms pour la réservation des tampons |
| Présélection E | 41,6 ms |
| SQL de routage et des contacts, mesuré dans PostgreSQL | 97,2 ms |
| Trois RPC résiduels | 50 842 octets, dont un contrôle final d’accès à 27,4 ms aller-retour |

Sur une vague à froid de 25 recherches à 5 000 restaurants, une seule instance a pris toute la vague et a téléchargé 9 fragments au total. 24 recherches ont rejoint des traitements en cours. Le résultat à 50 dépend davantage du nombre d’instances. Les deux vagues froides ont lu 81 et 63 fragments, contre 18 dans chacune des vagues après amorçage. Sur ces vagues, le SQL de routage et des contacts est resté entre 1,83 s et 1,94 s en médiane. Il demeure une source de latence sous concurrence. [Mesures JSON](helpeat-storage-edge-2026-12-22-mesures.json)

Le tas JavaScript maximal observé en fin de requête est de 57,7 Mio. Le poids maximal observé du cache est de 39,6 Mio. Les journaux fournissent 35 fins de workers `EarlyDrop`, avec un temps CPU médian de 1,045 s et un maximum de 1,456 s par worker. L’attribution du CPU individuel par étape et la mémoire totale du processus ne sont pas disponibles dans cette recette. [Télémétrie](helpeat-storage-edge-2026-12-22-telemetrie.json), [limites Supabase Edge Functions](https://supabase.com/docs/guides/functions/limits)

## Préparation quotidienne et protections

- `nightly-storage` capture les sources avec le parcours existant, reprend la préparation E puis prépare les fragments. `prepare-edge-storage` et `prepare-storage` permettent de reprendre une version existante. Les clés de composants et les groupes géographiques stables évitent de relire et recompresser les fragments inchangés. Les nouveaux fragments sont enregistrés progressivement sous leur empreinte et les reprises les réutilisent.
- Deux manifestes d’archives hébergés ont été préparés. Pour 1 000 restaurants, 68 objets distincts pour 3,05 Mo, dont 17 nouveaux. Pour 5 000 restaurants, 107 objets distincts pour 14,99 Mo, dont 32 nouveaux. Les corps gzip sont dans le bucket privé. L’accès public au bucket a échoué comme attendu. Le régime d’accès reste propre à chaque recherche et vérifie la publication, les désactivations, les retraits et les plats invalidés.
- Dans un PostgreSQL local isolé avec Storage simulé, deux publications successives ont basculé atomiquement en FR et VI. La deuxième a réutilisé 102 fragments sur 102 en 0,388 s avec zéro envoi. Une interruption a laissé deux points de reprise. La relance a réutilisé 100 fragments et n’a envoyé qu’un objet. Le retrait d’un objet propre à la nouvelle version a empêché sa bascule et conservé l’ancienne publication, avec l’événement `storage_incomplete_at_midnight`. Une session a relu la publication précédente via son identifiant. Au moment de la bascule, la fonction vérifie la complétude des deux langues et des objets privés. La publication reste à 00 h au Vietnam, soit 17 h UTC la veille.
- L’option de lecture Storage est câblée derrière `HELPEAT_OUTING_FAST_READ` et `HELPEAT_OUTING_STORAGE_BUCKET`. La recette privée a exécuté le moteur E hors génération. Les 30 relectures locales, les contrôles de l’adaptateur applicatif aux deux volumes, les 16 comparaisons hébergées FR/VI, GPS, plats V14 et exclusions, et les six contrôles hébergés de retrait et d’étanchéité entre recherches sont conformes. Les candidats, l’ordre, les fiches, les preuves et les empreintes de prompts sont identiques à leurs références. 155 tests unitaires ont réussi, dont trois ciblés sur le cache. Aucun appel Terra n’a été lancé.

## Budget, périmètre et point de décision

- Le point de départ était de 6,51 USD HT. Le maximum prévisionnel vérifié avant les vagues est de **6,64 USD HT** au cumul, sous le plafond de 10 USD HT. Le bucket a gagné 49 objets et 4 327 049 octets. Le budget applique par prudence 0,09 USD/Go au trafic, avec une réserve pour le stockage et les contrôles. L’estimation est distincte de la facturation finale, qui n’est pas constatée ici. Coût IA constaté de 0 USD. [Tarification Supabase du trafic sortant](https://supabase.com/docs/guides/platform/manage-your-usage/egress)
- La base, les quatre commandes Cron et les publications programmées ont été comparées avant et après les vagues. Les quatre empreintes de commandes et l’état de la deuxième publication nocturne sont identiques. Les essais ont eu lieu en dehors de la fenêtre protégée de 16 h 24 à 17 h 12 UTC. Le calendrier du 23 décembre est conservé. Cette publication n’a pas encore eu lieu au moment du bilan. [Télémétrie](helpeat-storage-edge-2026-12-22-telemetrie.json)
- Les vérifications hébergées portent sur les lectures, les manifestes et les contrôles d’accès. La bascule du nouveau parcours Storage à l’heure réelle reste à observer sur un créneau de recette distinct. Elle n’a pas été branchée aux Cron de l’environnement de test ni de production. Daily, HOME Reviews, HOME AI et la configuration d’E Medium n’ont pas été déployés. Le pilote du job 37 n’a pas été utilisé.
- Pour une future activation validée, sceller d’abord les fragments de la publication active et de sa version de secours. Vérifier le chemin de lecture privé, puis qualifier une bascule à minuit sur Helpeat-Test. En cas d’échec de préparation, la bascule garde la version active. En cas de régression du lecteur après une éventuelle activation, `HELPEAT_OUTING_FAST_READ=false` rétablit le parcours public existant. Conserver les références précédentes et les objets encore liés à une session ou au retour arrière durant cette vérification.
