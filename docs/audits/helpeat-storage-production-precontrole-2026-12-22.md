# Helpeat — Précontrôle de production du catalogue Storage

**Mise en production suspendue le 22 décembre 2026.** L’organisation Free dépasse le quota PostgreSQL et le projet a atteint le plafond des fonctions Edge. Aucun composant du candidat n’a été installé. La recherche publique sert toujours le lecteur E existant et aucun lien pilote n’a été activé.

## Ressources du projet

Le projet `ihuztjkblywzjdruusdj` est actif dans son organisation Free actuelle, en région Singapour, avec une instance Nano sous PostgreSQL 17.6. L’API indique `ACTIVE_HEALTHY` et le tableau de bord ne signale aucun transfert en cours. Le contrôle de transfert est désactivé pour le compte utilisé pour ce relevé. [Paramètres du projet](https://supabase.com/dashboard/project/ihuztjkblywzjdruusdj/settings/general) · [Transfert d’un projet](https://supabase.com/docs/guides/platform/project-transfer)

| Mesure | Observation |
|---|---|
| Quota PostgreSQL de l’organisation | **0,667 Go sur 0,5 Go** selon le tableau de bord, soit 133 % avec l’arrondi affiché |
| Taille PostgreSQL du projet | **651 824 275 octets**, soit 652 Mo, mesurés à 10 h 51 au Vietnam |
| Disque physique | 0,92 Go utilisés sur 2 Go, jauge à 47 % |
| CPU | 9 % dans le résumé de la base et 98 % dans la carte Infrastructure dont le graphique couvre le 15 au 22 décembre |
| Solde Disk I/O | **0 %** dans Infrastructure |
| Fonctions Edge | **100 fonctions actives** recensées pour un plafond Free de 100 |
| Invocations Edge de l’organisation | 121 877 sur 500 000 |
| Storage de l’organisation | 0,171 Go sur 1 Go en moyenne sur la période de facturation |
| Trafic sortant de l’organisation | 2,838 Go sur 5 Go et 1,01 Go sur 5 Go pour la part servie en cache |

Les deux valeurs de CPU proviennent de zones distinctes du tableau de bord. Les courbes CPU et Disk I/O sur les 60 dernières minutes n’étaient pas disponibles. Le relevé SQL ponctuel comptait 16 connexions, zéro requête concurrente active et zéro attente de verrou. Le mode PostgreSQL par défaut autorisait les écritures. [Infrastructure](https://supabase.com/dashboard/project/ihuztjkblywzjdruusdj/settings/infrastructure) · [Observabilité PostgreSQL](https://supabase.com/dashboard/project/ihuztjkblywzjdruusdj/observability/database)

La taille PostgreSQL du projet est mesurée au moment du relevé. Le quota PostgreSQL s’applique au niveau de l’organisation selon la moyenne quotidienne de la période de facturation. Le nouveau préparateur a aussi besoin d’écritures PostgreSQL pour sa file, ses fiches et ses publications et d’un emplacement pour sa fonction Edge. [Taille PostgreSQL et taille disque](https://supabase.com/docs/guides/platform/database-size) · [Quotas Free](https://supabase.com/pricing) · [Plafond des fonctions Edge](https://supabase.com/docs/guides/functions/limits)

## Version en service

| Composant | Version ou résultat vérifié |
|---|---|
| PWA | GitHub Pages a publié `13b29604f60879db2157cb4bdef5471885c87ad4` avec succès. Le téléchargement des en-têtes de la page a répondu HTTP 200. |
| Recherche publique | `restaurant-light-v12-test/public`, Edge v16, E et menus V14. Le code déployé sélectionne `gpt-6.1-terra` avec un raisonnement `medium` pour cette route. |
| Précontrôle public | `OPTIONS` HTTP 204 avec CORS pour la PWA et cache `retained-review-ratings-v1:compact_v1:menu-v14-e-2`. |
| Recherche HOME Reviews | `restaurant-light-v12`, Edge v8. |
| Daily | `helpeat-daily`, Edge v19. |
| Lecteur et préparateur Storage | Fonctions, tables de publication et worker recherchés absents. Le bundle public v16 ne lit pas `HELPEAT_OUTING_FAST_READ`. La valeur d’environnement n’a pas été consultée. |

Les deux RPC de lecture existantes sont réservées au rôle serveur parmi les rôles applicatifs inspectés. Le bundle Edge v16 et les empreintes des définitions Cron ont été archivés localement pour le retour arrière. [App Helpeat](https://ngpcao-spec.github.io/helpeat/) · [Déploiement Pages observé](https://github.com/ngpcao-spec/helpeat/actions/runs/50778679926/job/156699672529) · [Versions Edge et droits relevés](helpeat-storage-production-precontrole-2026-12-22.json)

## Catalogue et Cron

Le catalogue commun révision **692** couvre les **255 établissements actifs**. Pour **215**, la jointure de contrôle confirme une publication V14 réussie et le même Google Place ID. Les **40 autres** sont hors de ce contrôle précis. L’égalité des menus, variantes, preuves culinaires, rapports, GPS et horaires FR/VI reste à vérifier sur une première publication Storage complète. Trois entrées Outing étaient en attente dans le catalogue commun, sans erreur de rapport. La file de rattrapage du job 56 était vide.

| Job | Planification UTC relevée | Réussites | Plus long passage |
|---|---|---:|---:|
| 37 — Rétention des avis | `20 20 * * *`, pilote à 03 h 20 au Vietnam | 1 | 10,824 s |
| 53 — Nettoyage JEV | `2-59/6 * * * *` | 76 | 41,403 s |
| 55 — Catalogue commun | `1-59/2 * * * *` | 226 | 18,437 s |
| 56 — Rattrapage ciblé | `4-59/6 * * * *` | 76 | 0,097 s |

Les exécutions ont été observées de 03 h 20 à 10 h 52 le 22 décembre, heure du Vietnam. Les 42 définitions Cron ont les mêmes empreintes de commande, horaires et états aux deux relevés. Le premier passage naturel du pilote du job 37 est terminé avec succès. [Mesures du catalogue et de Cron](helpeat-storage-production-precontrole-2026-12-22.json)

## Performances et consommation

Le précontrôle n’a déclenché aucun lot, appel IA payant, test de charge ni service supplémentaire. La première publication et la recette sur compte de test restent **non vérifiées en production**. La carte, les recherches supplémentaires et les comparaisons de candidats attendent cette recette.

Sur Helpeat-Test Micro, le jeu synthétique de 250 restaurants a été préparé en 21 min 18 s. La mise à jour de 50 restaurants a pris 6 min 51 s. Les objets compressés conservés pour les deux publications représentent 942 Kio. Les schémas du banc, dont les jeux d’essai et les instantanés, totalisent environ 67,58 Mo de relations PostgreSQL. Le projet de test a enregistré 176,04 Mio de WAL sur la fenêtre de la première préparation. Ces relevés ne mesurent pas la charge du futur lot de production. [Recette hébergée et détail du WAL](helpeat-recette-immediate-supabase-2026-12-22.md)

## Conditions de reprise et retour arrière

1. Confirmer une marge mesurée sur PostgreSQL et Disk I/O et un emplacement Edge disponible. Recontrôler l’état du projet avant toute écriture.
2. Installer le lecteur et les composants nocturnes dédiés avec `HELPEAT_OUTING_FAST_READ=false`. Garder le coordinateur dédié suspendu jusqu’à la fenêtre 00 h 00–06 h 00 au Vietnam. À l’amorçage, préparer et valider ensemble les publications FR et VI, leurs fragments privés et les contrôles immédiats d’accès et d’invalidation.
3. Vérifier côté serveur l’identité du seul compte pilote et le refus des autres comptes avec le flag global maintenu à `false`. Comparer les candidats, preuves et exclusions avec Terra simulé, puis ouvrir le lien de recette au compte autorisé. L’activation générale attend la validation de cette recette.
4. En cas de régression après une future activation, fermer le pilote et remettre le flag global à `false`. Vérifier le retour des réponses via le lecteur E historique ainsi que le contrôle des caches et des droits. Si le binaire Edge est en cause, redéployer le bundle archivé de la v16 et vérifier son comportement et l’entête de cache de référence. Suspendre uniquement le nouveau coordinateur et conserver les publications et fragments pour l’analyse. Le précontrôle n’a requis aucun retour arrière.
