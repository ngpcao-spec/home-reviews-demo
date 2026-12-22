# Helpeat — Recette immédiate du préparateur autonome

**Les trois scénarios ont réussi sur Helpeat-Test Micro le 22 décembre 2026.** Supabase Cron a piloté la préparation Edge, les écritures dans Storage et les publications FR et VI. La recette s’est déroulée entre 08 h 30 et 08 h 58 au Vietnam, en 28 min 44 s. Les deux publications et les manifestes ont été contrôlés depuis une connexion indépendante au projet. [Mesures brutes et preuves](helpeat-recette-immediate-supabase-2026-12-22.json)

## Résultats

| Scénario | Durée totale | Appels Edge | Publication | Stockage supplémentaire |
|---|---:|---:|---|---:|
| Première préparation de 250 restaurants | 21 min 18 s | 60 | 250 fiches FR et 250 VI dans une même publication | 17 objets, 748,3 Kio |
| 50 restaurants modifiés | 6 min 51 s | 15, dont l’interruption contrôlée | 250 fiches FR et 250 VI dans une même publication | 4 objets, 193,7 Kio |
| Aucun changement matériel | 25,1 s | 0 | 0 nouvelle publication | 0 objet |

Le second scénario a réutilisé **200 fiches**, **13 des 17 objets du manifeste précédent** et **35 ensembles de preuves culinaires**. Le catalogue final référence 17 objets. Le bucket privé en contient 21, soit **942,0 Kio**, pour les deux publications conservées. Le jeu de 250 fiches provient de la recette synthétique déjà hébergée. Les 50 changements concernent 35 nombres d’avis et 15 menus. [Construction du jeu de test](../../scripts/sql/helpeat-outing-night-immediate-fixture.sql)

## Déroulement et isolation

- **Déclenchement autonome.** Supabase a enregistré 327 passages Cron sur les deux identifiants successifs de la tâche de recette. Les appels Edge ont été envoyés par PostgreSQL via `pg_net`. Le premier passage a enregistré les 250 entrées, puis une erreur d’alias SQL dans l’instrumentation du banc a arrêté l’amorçage avant tout appel Edge. Après correction, Cron a réutilisé la file persistée. La première publication a pris 19 min 28 s à compter de cette reprise. [Coordinateur de recette](../../scripts/sql/helpeat-outing-night-immediate.sql) · [Supabase Cron](https://supabase.com/docs/guides/cron)
- **Interruption du worker.** Une réponse HTTP 503 volontaire a interrompu Edge après la réservation réelle de huit fiches. Cron a repris les huit fiches **2 min 30,2 s** plus tard, après expiration du ticket et du bail. La première publication est restée active pendant la reprise. Les 74 autres appels Edge ont répondu HTTP 200.
- **Bascule atomique.** Une vérification indépendante a comparé les identifiants FR et VI dans chacune des deux publications. Les ensembles contiennent chacun les mêmes 250 établissements. Le test a présenté successivement un manifeste avec un objet Storage absent puis une fiche VI absente, dans des transactions de contrôle annulées. Les deux bascules ont été refusées et la publication précédente est restée active. Une session épinglée à cette version a continué à la retrouver après la bascule valide.
- **Aucun changement.** L’arrêt sur file vide a été vérifié. Le scénario a ensuite rejoué les 250 fiches à l’identique. Le pointeur actif est resté sur la deuxième publication, avec zéro invocation supplémentaire et zéro nouvel objet.
- **Recettes protégées.** Les horaires et les empreintes des commandes des 12 tâches déjà présentes sont identiques avant et après. La tâche immédiate s’est retirée seule, le jeton temporaire a été révoqué et les files de la recette sont vides. Le simulateur est réservé au projet Helpeat-Test, avec une fonction Edge, des RPC et un bucket dédiés. La fenêtre de production reste **00 h 00–06 h 00 au Vietnam**. [Adaptateur isolé d’horloge](../../scripts/render-helpeat-outing-night-immediate.mjs)

## Performances et consommation

| Mesure Edge sur les réponses réussies | Appels | P50 interne | P95 interne |
|---|---:|---:|---:|
| Compilation initiale des restaurants | 32 | 494 ms | 754 ms |
| Préparation initiale des fragments | 28 | 335 ms | 1 693 ms |
| Recompilation des 50 changements | 8 | 431 ms | 1 108 ms |
| Mise à jour des fragments | 6 | 468 ms | 1 095 ms |

Le tableau de bord Supabase compte **75 invocations**, dont un seul 5xx correspondant à l’interruption prévue. Il indique **241 ms de CPU en moyenne**, **1 101 ms au maximum**, **4,4 Mo de mémoire moyenne** et **943 ms de temps d’exécution moyen**. Le worker a mesuré jusqu’à 19,3 Mio de tas lors de ses échantillonnages. Les durées de bout en bout comprennent les limites de trois admissions par minute et l’attente du bail. [Mesures Edge du projet de test](https://supabase.com/dashboard/project/jyymmmbzfdxyhocucarv/functions/helpeat-outing-night-recipe) · [Limites du runtime Edge](https://supabase.com/docs/guides/functions/limits)

Les requêtes identifiées dans `pg_stat_statements` totalisent **14,99 s de temps SQL**, dont **6,73 s pour le coordinateur Cron** et **5,15 s pour l’enregistrement des fiches compilées**. Les deux transactions de publication ont pris **23,9 ms et 14,2 ms** dans le coordinateur. Le relevé du projet compte 201 blocs de 8 Kio lus et zéro octet temporaire ajouté sur les trois scénarios. La variation du WAL du projet atteint **176,04 Mio**, **48,14 Mio** et **15,29 Mio** respectivement. Le dernier chiffre inclut le rejeu volontaire des 250 fiches et leurs écritures de suivi. Les requêtes attribuées au banc ont enregistré **62,50 Mio de WAL**. Les séries de CPU et d’IOPS de l’hôte PostgreSQL étaient indisponibles sur le tableau de bord. [Requête de relevé](../../scripts/sql/helpeat-outing-night-immediate-readout.sql)

### Budget

**0 appel IA et aucun service externe supplémentaire.** La quote-part de 28 min 44 s au tarif Micro affiché de 0,01344 USD par heure vaut environ **0,0064 USD**, dans la période de fonctionnement déjà prévue pour Helpeat-Test. Le prévisionnel cumulé est de **6,84 USD HT**, réserve additionnelle de 0,10 USD comprise, sous le plafond de **10 USD HT**. Le coût facturé pour cette seule recette n’est pas isolé dans les mesures. [Tarifs Supabase](https://supabase.com/pricing)
