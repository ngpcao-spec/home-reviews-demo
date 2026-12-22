# Helpeat — Premier catalogue Storage en production

Le 22 décembre 2026 à **19 h 16, heure du Vietnam**, Supabase a publié les **255 établissements actifs** dans un seul catalogue FR et VI. Le premier passage du coordinateur a eu lieu à 16 h 36. L’amorçage complet a duré **2 h 40**. Le lien ouvre le pilote pour le seul compte Google autorisé. [Tester le pilote](https://ngpcao-spec.github.io/helpeat/?catalogue=storage#outing) · [Relevés structurés](helpeat-storage-initialisation-jour-2026-12-22.json)

## Vérification de la publication

| Contrôle | Résultat |
|---|---|
| Publication | `5bcb0eea-e1a4-4806-9d9e-c71b7aef7daa`, cycle du 23 décembre |
| Concordance FR et VI | 255 fiches par langue. Les identifiants concordent, avec zéro fiche manquante ou supplémentaire. |
| Concordance avec les établissements actifs | 255 sur 255 au relevé, avec des coordonnées GPS et des horaires structurés. |
| Données culinaires | 255 fiches avec leurs composants de menu et de rapport ainsi que les preuves culinaires FR et VI. 215 fiches ont un lien vers une publication de menu V14 vérifiée. |
| Fragments | 58 lots terminés, issus des 42 lots du plan initial après subdivision. Le manifeste référence 36 objets privés et compressés pour 1,1 Mio. Présence et taille de chaque objet vérifiées côté serveur. |
| Accès pilote | Un seul compte autorisé. HTTP 401 pour une demande anonyme. Formulaire et lecture des zones confirmés dans Chrome avec le compte autorisé, après application de la mise à jour PWA. |
| Recherche publique | E Medium et Terra Medium restent servis par la route v16. La configuration publique du lecteur n’a pas été basculée. |

Le catalogue a été figé à **16 h 48**. Un changement du dictionnaire arrivé après cette clôture est resté en attente pour le cycle suivant. [Contrôle SQL du catalogue](../../scripts/sql/helpeat-outing-night-production-readout.sql) · [Contrôle de l’accès pilote](../../scripts/sql/helpeat-outing-night-pilot-access.sql)

## Charge et traitements

| Relevé sur la dernière heure | CPU | Mémoire | Solde Disk I/O | Pic de connexions |
|---|---:|---:|---:|---:|
| Précontrôle à 16 h 33 | 8 % | 59 % | 94 % | 12 / 60 |
| Capture à 16 h 40 | 8 % | 72 % | 94 % | 11 / 60 |
| Compilation vers 17 h 00 | 9 % | 66 % | 93 % | 10 / 60 |
| Écriture des fragments vers 17 h 50 | 10 % | 73 % | 93 % | 14 / 60 |
| Fin de préparation à 19 h 06 | 16 % | 69 % | 83 % | 12 / 60 |

Le précontrôle SQL ne relevait aucun traitement métier avec bail d’import, de synchronisation ou de JEV actif. Le préparateur a conservé ses contrôles de charge, ses lots de huit et un ticket actif au maximum. Les passages simultanés des jobs 37 et 53 ont différé les admissions. Le solde Disk I/O est une mesure du tableau de bord. Le volume de WAL et les écritures temporaires ci-dessous sont des deltas de l’ensemble du projet sur la période. [Observabilité Supabase](https://supabase.com/dashboard/project/ihuztjkblywzjdruusdj/observability) · [Définition du solde Disk I/O](https://supabase.com/docs/guides/platform/compute-and-disk)

- Le Cron temporaire a réussi 161 passages et cumulé 45,891 s. Le passage le plus long a duré 4,744 s. Supabase a exécuté l’amorçage de façon autonome.
- Edge a reçu 108 admissions. Les 32 invocations de compilation ont produit les 255 fiches. Les 74 invocations de préparation des fragments incluent 16 passages de subdivision. Le tas du worker a culminé à 24,6 Mio dans les journaux.
- Le projet a enregistré 15 168 blocs lus, 700,5 Mio temporaires et 118,2 Mio de WAL supplémentaires entre le précontrôle et la publication. Le compteur de deadlocks est stable.
- Une invocation du dictionnaire a rendu HTTP 503 à 16 h 42. PostgreSQL appliquait `safeupdate` à PostgREST et a bloqué un `UPDATE` sans clause `WHERE`. Après une courte pause, les écritures du préparateur ont été ciblées sur leur ligne de coordination. La compilation a repris avec la capture déjà enregistrée. [Correctif du préparateur](../../scripts/sql/helpeat-outing-night.sql) · [Correctif des déclencheurs du préparateur](../../scripts/sql/helpeat-outing-night-source.sql)
- Le job 37 a enregistré une fermeture SSL inattendue à 17 h 15. Le coordinateur temporaire a effectué un passage de 185 ms sans lancer de lot au même moment. La cause de la fermeture SSL reste à confirmer. Les jobs 53, 55 et 56 ont réussi tous leurs passages recensés dans la même fenêtre.

**L’intervention a déclenché zéro appel IA payant.** Les tests locaux ont réussi sur 159 contrôles serveur, dont le rejeu des 12 scénarios archivés, et 117 contrôles PWA. La vérification en production a chargé seulement le formulaire et les zones. Les recommandations réelles et la recette physique sur iPhone restent à tester. Le coût Supabase de l’amorçage ne fait pas l’objet d’une facturation isolée.

## Retour au créneau nocturne

L’exception ciblait la première publication. Son échéance de 18 h 20 a été portée à 19 h 15 puis à 19 h 35 afin d’absorber la subdivision des gros fragments et la validation FR et VI à la cadence prévue. L’activation du catalogue à 19 h 16 a fermé l’exception. Le Cron provisoire a été retiré. PostgreSQL et le worker Edge v5 appliquent de nouveau le créneau **00 h 00–06 h 00** au Vietnam. La première soumission du SQL de restauration a été rejetée à la validation et corrigée. La restauration finale a été vérifiée avec `daylight` côté SQL et HTTP 409 côté Edge.

Le job 59 a conservé son horaire `* 17-22 * * *` en GMT et son empreinte. Les 43 tâches Cron préexistantes correspondaient aux définitions de départ après le retour au créneau nocturne. Le contrôle anticipé du coordinateur avait renvoyé `cycle_published`.

**Premier passage naturel vérifié le 23 décembre à 01 h 06, heure du Vietnam.** Le job 59 a démarré à 00 h 00 min 00,156 s. Les **67 passages** observés ont tous réussi. Le plus long a duré 317,1 ms. Le compteur d’admissions Edge est resté à **108** et la publication active `5bcb0eea-e1a4-4806-9d9e-c71b7aef7daa` correspond à l’unique événement du cycle. Aucun brouillon, ticket actif ou Cron temporaire n’a été trouvé. Les bornes de **00 h 00 et 06 h 00** ont également été contrôlées côté SQL.

Le relevé se termine à 01 h 06. Les passages suivants et la préparation d’une nouvelle publication restent non vérifiés dans ce contrôle ponctuel.

Les versions Edge de la recherche publique, de Daily et de HOME Reviews sont respectivement v16, v19 et v8. Helpeat-Test et la puissance de calcul du projet sont restés hors de l’intervention.

## Retour arrière du pilote

Désactiver la ligne autorisée de `helpeat_nightly.pilot` pour retirer l’accès à la prochaine requête authentifiée. La publication Storage peut être conservée pour l’analyse. Le parcours public reste accessible depuis son URL habituelle. [Recherche publique Helpeat](https://ngpcao-spec.github.io/helpeat/#outing)
