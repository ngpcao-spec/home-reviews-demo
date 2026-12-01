# Rapport sur les 150 derniers avis et cadences Cron

## Correctif du rapport

Le lancement manuel ou automatique passe par `enqueue_current_report`.
Le sélecteur SQL retient les 150 identifiants Google distincts les plus récents
selon la date de publication, avec un ordre stable en cas d’égalité. Les notes
sans texte comptent. La sélection comprend les avis déjà disponibles dans le
corpus opérationnel, quelle que soit leur ancienneté.

La migration `20261201134753_freeze_latest_report_reviews_without_retention.sql`
retire l’appel au nettoyage de la fonction de gel. Une même sélection sert au
nombre d’avis, à la moyenne, à l’empreinte, aux données JEV/Sol et aux citations.
La lecture du statut compare l’empreinte au corpus courant. Une rotation après
le lancement peut rendre la publication datée et périmée. Elle ne remplace
aucun avis dans l’instantané de la génération en cours. Les barrières de
rechargement, d’abandon, d’expiration et de changement de politique restent
actives. La reprise manuelle conserve le choix initial de réutilisation ou non
de JEV. La rétention à l’ingestion, l’historique et les seuils automatiques
restent inchangés.

La génération de la synthèse exige toujours au moins un avis textuel dans
la sélection. Les avis sans texte contribuent aux statistiques de notes dès
qu’une synthèse peut être lancée.

## Mise en production proposée

1. Avant livraison, relever le moteur actif, les versions des fonctions
   et les empreintes des fonctions SQL remplacées. Exporter leurs définitions
   exactes avec `pg_get_functiondef`, ainsi que les métadonnées de déploiement
   et le bundle précédent de `process-historical-report-jobs`. Vérifier
   `latest_reviews_150_v1`, `jev_sol_v2` et `batch_initial_v1`.
2. Déployer d’abord `process-historical-report-jobs` avec le support des
   identifiants Google dans le nouvel instantané. Le worker reconnaît les
   anciens instantanés. Appliquer ensuite la migration isolée. Aucun changement
   de cadence dans cette livraison. Vérifier les signatures, les droits et les
   définitions installées en lecture seule. Observer le prochain rapport
   déclenché dans le cadre normal, sans provoquer un appel de contrôle.
3. Pour chaque rapport observé, comparer les identifiants gelés et publiés,
   la date d’arrêt du jeu, les dénominateurs, les notes et l’appartenance des
   citations à ce jeu. Vérifier les états après rotation du corpus, l’absence
   de réservation en double et l’absence de régression sur les publications
   existantes. Surveiller aussi le temps de lancement et de lecture.
4. Diagnostiquer et borner le rattrapage de #36 dans une livraison séparée en
   conservant sa cadence actuelle. Établir au moins 24 heures de reprise saine
   sur le rythme de six minutes. Vérifier les timeouts, les deadlocks, la
   progression des vérifications automatiques, les baux et la taille des files.
   Mesurer le délai création → première réservation des lots JEV et le délai
   réception → étape suivante sur les dossiers ordinaires. Comparer par type
   de traitement et attendre un volume suffisant pour conclure.
5. Pour #37, relever la charge de rattrapage sur au moins 24 à 48 heures après
   la correction du rapport et la stabilisation des exécutions. Confirmer que
   les imports et synchronisations imposent eux-mêmes le corpus opérationnel,
   que les données historiques et preuves attendues restent disponibles, et
   que les expirations urgentes sont traitées indépendamment. Si ces contrôles
   passent, tester **uniquement #37** à 04 h 22 au Vietnam
   (`22 21 * * *`, paramètre Cron GMT), en conservant la commande, l’utilisateur
   et le statut actif. Ne pas désactiver #37. Attendre deux exécutions
   quotidiennes réussies. Vérifier l’absence de stock croissant à nettoyer,
   de statut périmé incohérent, de nouvelles attentes ou de régression de
   l’historique.

### Cadences et retour arrière

#36 est déjà actif à `*/6 * * * *`. Aucun changement de cadence n’est
proposé. Sa commande est `set role service_role; select public.jev_batch_recover();`.
Il récupère les réveils manqués, traite les contrôles automatiques différés
et nettoie les données JEV temporaires. Les timeouts observés remontent au
recalcul d’empreintes lors du retrait des sources partagées expirées.
Le parcours nominal dispose de réveils directs. Sur les lots observés les
sept jours précédant l’audit du 1er décembre, le délai création → première
réservation était de 12,8 s au 95ᵉ centile pour sept rapports et de 20,4 s
pour quatorze lots de nouveaux avis. Ces mesures datent du 29 novembre.
Le secours à six minutes reste à valider après résolution de ces échecs.

#37 est actif à `3-59/6 * * * *` et exécute
`select public.maintain_recent_review_corpora()`. Le balayage applique la
rétention opérationnelle, met à jour les empreintes et les états périmés,
retire les sources remplacées et purge les événements de rétention après
90 jours. Il conserve une fonction de rattrapage.

Les commandes ci-dessous sont préparées pour une exécution ultérieure.
Contrôler d’abord la correspondance du numéro, du nom, de la commande et
de la cadence dans `cron.job`.

```sql
-- Après validation des préconditions et autorisation de la bascule
select cron.alter_job(job_id := 37, schedule := '22 21 * * *');
-- Retour arrière si une exécution est manquée ou si les contrôles régressent
select cron.alter_job(job_id := 37, schedule := '3-59/6 * * * *');
```

Pour annuler le correctif du rapport, restaurer d’abord la définition
précédente de `freeze_recent_review_source` pour les lancements futurs. Garder
le worker compatible et les protections pendant la clôture ou l’expiration
des générations créées par la nouvelle version. Restaurer ensuite les six
autres définitions remplacées et le bundle précédent. Aucune suppression de
rapport, nouvelle génération ni réécriture d’avis n’est requise.

## Autres tâches de production configurées à la minute

| Jobs actifs | Rôle de la cadence |
|---|---|
| #2 planification des avis, #7 worker de synchronisation | Réveil des échéances, lancement et suivi des collectes. Garder le délai actuel. |
| #8 import initial, #9 worker de rapport | Parcours utilisateur. Garder les reprises périodiques malgré les réveils directs. |
| #41 enrichissement Google Maps | Dispatcher actif, enrichissement désactivé. Cadence sans effet utile démontré actuellement. |
| #42 Rainminer, #45 classement des menus, #46 images de plats | Tâches asynchrones. La cadence fixe le délai de file. |
| #43 notifications d’avis | La cadence fixe le délai de livraison des alertes. |
| #51 préparation quotidienne Helpeat | La fonction couvre uniquement les échéances à +4 et +5 minutes. Garder la cadence à la minute. |

Les jobs #10 à #22, #29, #33, #34, #39 et #49 ont aussi une expression à la
minute et sont désactivés. Aucune autre fréquence n’est proposée dans ce
travail.
