# Rapports HOME Reviews sur demande

Un clic ouvre une tentative avec un identifiant stable. La base verrouille le restaurant et fige jusqu’à 150 avis Google distincts, du plus récent au plus ancien selon leur publication. Le même corpus fournit tous les scores, les textes transmis à l’analyse et les sources citées. Les notes sans commentaire participent aux scores. Le parcours de synthèse existant exige au moins un commentaire exploitable.

Le worker prépare le corpus et le dossier JEV depuis la file existante. Il enregistre chaque réponse JEV avant de continuer, puis prépare et valide la synthèse Sol. La publication et ses preuves sont enregistrées ensemble. Le navigateur lit le statut et le rapport publié. Le rapport précédent reste consultable jusqu’à la validation du suivant.

Une erreur de traitement clôt la tentative. La date limite est fixée à 20 minutes après le clic. Le worker vérifie les échéances sur son passage normal et les réservations fournisseur ainsi que la publication vérifient aussi cette limite. Un nouveau clic sur « Recommencer le rapport » crée un autre identifiant, sélectionne à nouveau les avis et repart du premier lot. Le client affiche le risque de nouveaux frais. Le worker peut poursuivre les étapes d’une tentative encore active, comme projeter une réponse JEV déjà reçue.

## Tâches planifiées

| Tâche | Rôle après la modification |
| --- | --- |
| #9 `home-reviews-historical-report-worker-v1`, chaque minute | Traite la file de préparation et marque en échec les tentatives arrivées à échéance. |
| #36 `home-reviews-jev-batches-recovery-v1`, toutes les 6 minutes | `set role service_role` puis `select public.jev_batch_recover()` réveille les lots encore actifs. Chaque worker actualise uniquement les analyses dont sa tentative dépend. Les projections sont enregistrées avant le réveil de leurs consommateurs. |
| #37 `home-reviews-recent-text-retention-v1`, minutes 3, 9, …, 57 | Conserve sa commande et la définition de `maintain_recent_review_corpora`. Le registre protège les nouvelles tentatives d’un retrait par la maintenance historique. |
| `home-reviews-manual-report-cleanup-catchup-v1`, minutes 11 et 41 | Rattrape jusqu’à huit nettoyages échus en déclenchant un traitement distinct pour chaque tentative. Le déclenchement principal intervient dès la fin de la tentative. |
| `home-reviews-shared-review-jev-expiry-v1`, minutes 2, 8, …, 56 | Conserve l’expiration des travaux JEV propres aux nouveaux avis, séparément des rapports. Les données encore référencées par un autre consommateur restent protégées. |

Le nettoyage du rapport est idempotent et vise son seul identifiant de tentative. Il libère les copies de travail après leur dernier usage, conserve le registre de consommation et attend une réponse fournisseur dont le bail est encore valide. S’il rencontre une dépendance active ou échoue, le rapport reste publié ou la tentative reste en échec. Une erreur de nettoyage ne verrouille jamais le démarrage d’un nouveau rapport.

## JJ Seafood

La tentative du 1ᵉʳ décembre 2026 à 21 h 17 au Vietnam est restée en étape JEV avec 123 commentaires répartis en trois lots de 50, 50 et 23. Le premier lot a un reçu durable HTTP 200 et aucune projection. Sa consommation enregistrée est de 24 997 tokens en entrée et 13 435 en sortie. Les deux suivants n’ont aucune réservation fournisseur. Sol n’a aucune réservation et aucun rapport n’a été publié pour cette tentative.

`jev_shared_refresh` dépassait le délai de requête PostgreSQL après la réception. La fonction examinait des projections de lots non liés pour vérifier leurs empreintes. La transaction de secours #36 exécutait également l’ancien nettoyage avant validation du réveil, ce qui pouvait annuler la mise en file du réveil en cas de délai dépassé.

Le script `scripts/sql/close-jj-seafood-report.sql` cible la demande, le lot JEV et le premier reçu observés. Il marque cette tentative en échec avec le motif `REPORT_JEV_REFRESH_INTERRUPTED` si les conditions sont toujours réunies. S’il constate que le nouveau délai l’a déjà clôturée, il termine sans modification. Le reçu est comptabilisé par le nettoyage ordinaire de la tentative.

## Livraison ultérieure

1. Vérifier `jev_sol_v2` avec `batch_initial_v1`, les accès du planificateur et la migration `20261201134753`. Vérifier qu’aucun même restaurant n’a plusieurs demandes actives, y compris entre abonnés au catalogue partagé, puis sauvegarder les définitions et la configuration existantes.
2. Déployer `process-historical-report-jobs` avec le mode de nettoyage, puis `jev-batch-experiment`, `generate-historical-report`, `get-historical-report-status` et `parallel-reports`. Le worker de nettoyage doit reconnaître le mode dédié avant sa première mise en file par la base.
3. Appliquer `20261201152425_manual_report_attempt_lifecycle.sql`. Vérifier les échéances reprises sur les demandes actives et, si la tentative de JJ Seafood est toujours dans l’état relevé, appliquer le script ciblé. Examiner toute divergence en lecture seule.
4. Installer les deux tâches séparées décrites dans `scripts/sql/manual-report-lifecycle-schedules.sql` et publier le client. Contrôler la lecture du rapport précédent et les états depuis un compte autorisé.
5. Observer une prochaine génération demandée normalement. Contrôler le corpus publié, ses preuves, les réservations JEV et Sol et le journal de consommation après le nettoyage.

Pour un retour arrière, suspendre les nouveaux lancements et laisser les tentatives déjà engagées atteindre un état terminal. Vérifier que le nettoyage des nouvelles tentatives est terminé avant de restaurer les anciennes fonctions. Si un nettoyage reste en attente, garder la protection de `private.retention_retire_source` pour les tentatives inscrites au registre. Retirer uniquement les deux tâches ajoutées avec `cron.unschedule`. Conserver le registre des tentatives, les publications, leurs preuves et le registre des dépenses.
