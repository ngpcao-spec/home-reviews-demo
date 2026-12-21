# Helpeat · Recherches concurrentes et recette Edge

Le banc part de la qualification 4891073. Un contrôle en lecture seule du catalogue publié le 21 décembre 2026 à 21 h 01 au Vietnam a compté **249 établissements actifs**, révision 642. Le profil local reprend le jeu synthétique antérieur de 5 000 établissements, dont 900 dans la zone de Hồ Chí Minh. Les mesures Edge hébergées attendent un projet isolé autorisé. [Qualification de référence](https://github.com/ngpcao-spec/home-reviews-demo/blob/4891073117a2d8861e2c240231844853a7d3fe0d/docs/audits/helpeat-qualification-catalogue-national-2026-12-21.md) · [Candidat de qualification 650e6ff](https://github.com/ngpcao-spec/home-reviews-demo/commit/650e6ff34673f19a98e3ba7463fa4598f80071b2)

## Origine du P95 de 48,898 s

Dans l’archive, la requête au P95 a passé 1,792 s dans les opérations SQL chronométrées et reçu 8,83 Mo de catalogue. L’archive ne ventile pas les 47,106 s restantes. Le rejeu instrumenté obtient **49,318 s au P95** avec les mêmes 50 requêtes simultanées et un pool local de 16 connexions.

Le tableau décompose **une même requête**, celle qui fixe le P95 du rejeu. Les temps de chaque ligne peuvent donc être additionnés.

| Étape | Temps, s |
| --- | ---: |
| Attente de connexions du pool PostgreSQL local | 25,691 |
| Exécution SQL, contrôle de disponibilité compris | 3,613 |
| Aller-retour hors exécution SQL | 10,649 |
| Lecture et copie du corps de la réponse dans Deno | 2,265 |
| Décodage UTF-8 et désérialisation JSON, pilote et lecteur compris | 0,270 |
| Encodage de la réponse par l’adaptateur local | 0,038 |
| Présélection JavaScript et assemblage des candidats | 0,361 |
| Construction et sérialisation du prompt | 0,003 |
| Temps résiduel entre les mesures | 6,428 |

L’attente du pool représente **52 %** du temps de cette requête. L’aller-retour hors exécution SQL englobe le transport TCP local, la sérialisation côté serveur et l’attente des callbacks du pilote. Le banc ne permet pas d’assimiler ce poste à de la latence réseau pure. Le résiduel comprend des reprises asynchrones, les opérations autour des appels et la contention du processus Deno. La construction du prompt n’est pas le poste limitant.

Le pic RSS de la référence est de 2,45 Gio pour l’ensemble du processus Deno. Les mesures de mémoire incluent les allocations conservées d’une vague à l’autre. Elles ne représentent pas la mémoire par isolate Edge. En séquence, le P95 de la référence est de 1,502 s sur huit mesures. [Profilage des requêtes](../../scripts/profile-helpeat-outing-concurrency.mjs)

## Index compact et lecture régionale mutualisée

| Variante expérimentale | P95 à 50, s | Octets PostgreSQL sur 150 requêtes, Mo | Pic RSS global, Gio | Échecs ou écarts |
| --- | ---: | ---: | ---: | ---: |
| Référence | 49,318 | 1 415,1 | 2,45 | 0 |
| Index compact | 24,288 | 592,8 | 2,89 | 0 |
| Lecture régionale mutualisée | 28,086 | 263,3 | 2,93 | 0 |
| Index compact et lecture mutualisée | 17,939 | 246,8 | 2,91 | 0 |

La combinaison réduit le P95 de **63,6 %** et les octets reçus de PostgreSQL de **82,6 %** sur ce rejeu. La mémoire du processus partagé n’a pas diminué dans ce protocole. Le résultat à 50 requêtes reste au-dessus d’une seconde. Les variantes sont évaluées sur l’instantané figé, sans appel à Terra.

L’index compact utilise la projection de découverte déjà présente pour deux formulations connues de souhait d’ambiance en vietnamien et en français. Les fiches détaillées et le prompt des candidats présélectionnés restent complets. Les demandes culinaires et les formulations libres gardent l’index intégral dans l’étude. Une extension à d’autres intentions exige des comparaisons exactes des candidats, de leur ordre, des indices de plats et des preuves.

La mutualisation regroupe uniquement une lecture **en cours** du catalogue public régional. La clé est composée de la publication, de la zone publique normalisée, de la langue et du format d’index. Chaque demande récupère ses propres éléments lexicaux et exclusions, puis suit les contrôles de disponibilité. La requête commune ne reçoit ni GPS, ni texte libre, ni liste d’exclusions, ni identifiants utilisateur. Elle n’est pas conservée après la résolution de la lecture. Les requêtes GPS, les réponses préparées, les droits et les métadonnées propres à la demande ne passent pas par cette mutualisation.

Les variantes mutualisées ont combiné 147 lectures régionales sur 150. Les essais complémentaires ont contrôlé une exclusion explicite, une demande culinaire, la séparation par langue et le retrait des requêtes GPS du partage. Les 600 requêtes de comparaison à 50 ont retrouvé le même ordre, les mêmes preuves et le même prompt que la référence. L’étape suivante dans l’isolat consiste à vérifier les retraits de droits pendant une rafale, la latence sur des isolates distincts et la capacité du pool. Une mutualisation locale à un processus ne se propage pas à d’autres isolates.

## Projet Supabase Micro isolé

Le devis de l’organisation Pro existante indique **10 USD par mois** pour un projet Micro additionnel. Le calcul Micro est facturé à **0,01344 USD/h**. À 72 heures, le calcul brut revient à **0,97 USD** avant crédits. La matrice contient 3 270 sondes de recherche et jusqu’à 84 lots de préparation, répartis entre 249, 1 000 et 5 000 établissements. L’enveloppe de trafic préparée est de 35 Go. [Tarif horaire de calcul](https://supabase.com/docs/guides/platform/manage-your-usage/compute)

| Poste | Hypothèse sur 72 heures | Coût estimé |
| --- | --- | ---: |
| Calcul Micro | 72 h à 0,01344 USD/h | 0,97 USD |
| Disque de base | 8 Go inclus, taille par défaut conservée | 0 USD |
| Stockage d’objets et options | Aucun stockage d’objets ni option additionnelle prévue | 0 USD |
| Trafic sortant non mis en cache | 35 Go dans le solde des 250 Go Pro | 0 USD |
| Invocations Edge | Dans le solde des 2 millions d’invocations Pro | 0 USD |
| Total Supabase avec franchises disponibles | Hors taxe et avant éventuels crédits | **0,97 USD** |

Si le solde d’egress est épuisé, compter jusqu’à **3,15 USD** pour 35 Go à 0,09 USD/Go. Si les appels font franchir un palier de facturation Edge, ajouter **2 USD** pour un paquet. L’estimation prudente est donc **6,12 USD hors taxe** dans ce scénario, avec 8 Go de disque et sans achats additionnels. Les quotas sont partagés par l’organisation et leur solde n’a pas été confirmé. Le précédent essai local occupait environ 407 Mio après deux publications, sans compter les tables source. Le plan charge un volume à la fois. Le contrôle du disque sur le projet hébergé devra inclure les données de travail, le WAL et les écritures temporaires. Les prix sont à appliquer à la consommation réelle et au nombre d’heures du projet au moment de sa fermeture. [Disque Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/disk-size) · [Trafic Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/egress) · [Invocations Edge](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations)

### Recette prête à lancer après autorisation

1. Créer le projet Micro de qualification à Singapour, dans l’organisation Pro. Utiliser un token de worker neuf, activer le mode de qualification dans ce projet seulement et contrôler que son identifiant diffère de tous les projets actifs. Préparer la fermeture à l’issue des 72 heures.
2. Charger successivement les jeux synthétiques de 249, 1 000 et 5 000 établissements. Les trois jeux ont été construits localement. Ils contiennent respectivement 45, 180 et 900 établissements dans la zone dense testée. Chaque jeu comporte une publication active et une prépublication scellée contenant 224 fiches de travail. La commande locale accepte les trois volumes, par exemple `node scripts/qualify-helpeat-outing-national.mjs 60927 archive.json fixture-249.json hosted-fixture-249`. Exporter les schémas synthétiques `private` et `public` depuis cette base locale avec `pg_dump`, en conservant les ACL des RPC. Les réimporter dans le projet de qualification vierge. Vérifier les privilèges, les refus d’accès et la référence du projet avant d’exposer la sonde. Utiliser une entrée `volume`, `active`, `preview` par mesure dans le manifeste du lanceur.
3. Exécuter la matrice à 1, 10, 25 et 50 recherches simultanées, avec puis sans un lot de préparation sur la prépublication. Relever le chevauchement de chaque sonde avec une préparation qui a obtenu des fiches. Le lanceur compare les horodatages des deux traitements Edge et précise les vagues sans lot actif. Vérifier la stabilité de l’UUID actif. Mesurer le temps du client, de l’Edge, les phases internes, la mémoire du runtime, les erreurs, les octets et le hash du prompt. Comparer séparément les vagues avec chevauchement observé, en tenant compte de l’écart possible entre les horloges des isolates.
4. Faire traverser deux fenêtres successives à l’isolat pour vérifier publication atomique, continuité d’une recherche épinglée, fin de bail et conservation de la dernière version complète. Comparer les métriques Supabase de l’isolat aux fichiers locaux. Procéder ensuite à la fermeture du projet de test prévu au budget.

Le lanceur propose un mode plan sans réseau. L’exécution exige les UUID synthétiques du projet isolé et refuse les identifiants des projets connus. La recette a parcouru les 1 090 sondes et 28 déclenchements d’un volume avec des réponses simulées localement. Les mesures du pool hébergé restent à obtenir dans les traces ou les métriques de Supabase. [Lanceur de recette](../../scripts/qualify-helpeat-outing-hosted.mjs)

## Cloud Run Jobs et Cloud Scheduler

Placer le conteneur à Singapour, `asia-southeast1`, près de Supabase `ap-southeast-1`. Préparer deux tâches Scheduler en UTC. La prépublication démarre à 15 h UTC, soit 22 h au Vietnam. Le job de clôture est réveillé à 16 h 42 UTC, se cale sur l’horloge SQL et ouvre la capture à 16 h 46 UTC. La bascule atomique reste à 17 h UTC, soit minuit au Vietnam. L’exécution et les reprises sont hébergées. [Régions Supabase](https://supabase.com/docs/guides/platform/regions) · [Planification d’un Cloud Run Job](https://cloud.google.com/run/docs/execute/jobs-on-schedule)

- **Identités et secrets.** Utiliser un compte de service d’exécution, un compte Scheduler autorisé à invoquer uniquement les deux jobs et des secrets versionnés pour les deux connexions SQL et le token du worker. Les identifiants et le contenu des recherches ne sont pas journalisés. Le client SQL utilise une connexion de session TLS.
- **Reprise.** Une exclusion mutuelle par phase et jour limite les déclenchements doublés. Après une interruption, le job reprend l’UUID scellé. Il attend un bail encore valide si la fenêtre le permet et laisse le worker contrôler l’écriture de chaque lot. Si une capture reste incomplète ou arrive hors fenêtre, le journal identifie le blocage et la bascule garde le dernier catalogue complet.
- **Capacité.** Une instance par job, 1 vCPU et 512 Mio pour le client de maintenance. Un essai dans Cloud Run doit confirmer la mémoire de capture et le débit avant d’ajuster cette taille. Le budget de la clôture s’arrête avant minuit. L’alerte de capacité utilise le nombre de fiches en attente et l’heure de fin prévue.
- **Mise en service ultérieure.** Construire l’image depuis le contexte de qualification, figer son digest et déployer deux jobs avec les arguments `preview` et `nightly`. Configurer Scheduler en OAuth pour appeler `https://run.googleapis.com/v2/projects/PROJECT/locations/asia-southeast1/jobs/JOB:run`. Vérifier d’abord les passages à vide dans l’isolat. [Conteneur](../../ops/helpeat-outing-cloud/Dockerfile) · [Client autonome](../../scripts/run-helpeat-outing-cloud.mjs)

| Poste Google Cloud | Franchise ou tarif | Estimation avant franchise |
| --- | --- | ---: |
| Jobs à Singapour | 0,0000216 USD/vCPU-s et 0,0000024 USD/Gio-s. Franchise mensuelle appliquée selon les prix de référence de niveau 1, à hauteur de 240 000 vCPU-s et 450 000 Gio-s à ces prix | **0,82 USD/mois** pour 20 min/jour au total, soit 0,08 USD pour trois jours |
| Deux tâches Scheduler | Trois tâches incluses par compte de facturation, puis 0,10 USD par tâche et par mois | 0,20 USD/mois |
| Trois versions de secrets | Six versions actives et 10 000 accès inclus. Les versions supplémentaires sont facturées 0,06 USD par version et par mois | 0,18 USD/mois hors accès additionnels |
| Image dans Artifact Registry | 0,5 Gio-mois inclus puis environ 0,10 USD/Gio-mois | 0,05 USD/mois pour 0,5 Gio |

Le calcul et la planification entrent dans leurs franchises si le compte Google Cloud en dispose encore. Les jobs sont facturés pendant leur exécution, avec une minute minimale par instance. Les sorties vers l’Internet public sont un poste distinct. Au tarif Premium de 0,12 USD/Gio vers l’Asie hors destinations particulières, 6 Gio mensuels coûteraient environ 0,72 USD si le trafic emprunte ce trajet. Ce volume correspond à un ordre de grandeur de la capture lourde répétée quotidiennement, et devra être vérifié après configuration. Les deux modes du client ont été vérifiés localement à blanc. La construction de l’image, le trafic et les reprises Cloud restent à tester sur un compte autorisé. [Prix des jobs à Singapour, sélection régionale](https://cloud.google.com/run/pricing#jobs) · [Scheduler](https://cloud.google.com/scheduler/pricing) · [Secret Manager](https://cloud.google.com/secret-manager/pricing) · [Artifact Registry](https://cloud.google.com/artifact-registry/pricing) · [Tarifs réseau](https://cloud.google.com/vpc/network-pricing#internet_data_transfer)

## Vérifications et état

- **OK — Serveur.** La suite complète a donné 3 833 réussites, un dépassement du délai de cinq secondes dans le test de statistiques et deux tests conditionnels ignorés. Les 12 tests du fichier de statistiques ont réussi en exécution isolée avec un délai de 30 secondes. Les deux tests conditionnels ont ensuite réussi, dont celui sur deux connexions PostgreSQL réelles. Chacun des 3 836 tests est donc passé au moins une fois.
- **OK — Catalogue et PWA.** Après la dernière instrumentation, les 19 tests ciblés du lecteur rapide et du catalogue ont réussi, avec les 12 scénarios archivés. Les 117 tests de la PWA au commit ddfce07 ont réussi. Le contrôle de type Deno du lecteur Edge et du worker a réussi.
- **OK — Isolation locale.** La capture segmentée a conservé le même instantané pendant une écriture concurrente. Le test suivant a vu le changement. Les deux horaires du lanceur Cloud ont passé leur exécution à blanc. Le lanceur hébergé a refusé un identifiant de production avant le premier appel HTTP.
- **Non vérifié — Hébergement.** Connexions et mémoire réelles du Micro, débit et temps Edge pendant la préparation, deux bascules hébergées et reprises Cloud. Les mesures de laboratoire et le test à réponses simulées sont identifiés dans le JSON.

Le module de profilage local et les plans hébergés sont publiés sur la branche de qualification. La création du Micro et le déploiement restent soumis à autorisation. Le lecteur rapide en production reste désactivé. **Aucun appel IA payant et aucune modification de production.** [Résultats JSON](helpeat-edge-concurrence-2026-12-21.json)
