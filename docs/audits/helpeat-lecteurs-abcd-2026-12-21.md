# Helpeat · Comparatif hébergé des lecteurs A, B, C et D

**Verdict KO pour une mise en production sur la base de cette recette.** À 5 000 établissements, D a réussi 10 recherches simultanées sur 10, puis 16 sur 25. À 1 000 établissements, C a obtenu le meilleur résultat à 25 recherches simultanées avec 20 réussites sur 25. Aucune variante n’a réussi une vague de 25 sans erreur. Le protocole a arrêté chaque montée en charge après des échecs répétés, avant le palier de 50.

Les 188 nouvelles recherches sont distinctes des 3 270 du rapport de référence. Elles sont réparties en 101 réussites et 87 échecs. Les moteurs Daily, HOME Reviews et HOME AI ainsi que le pilote du job 37 sont hors du périmètre. [Recette hébergée précédente, 7d516f0](https://github.com/ngpcao-spec/home-reviews-demo/blob/7d516f056b418a0711d2766e7fffb86e0189c38a/docs/audits/helpeat-recette-hebergee-2026-12-21.md) · [Mesures et résultats JSON](helpeat-lecteurs-abcd-2026-12-21.json)

## Périmètre et variantes

La charge a été exécutée le 21 décembre 2026 entre 16 h 10 et 16 h 14 UTC, soit de 23 h 10 à 23 h 14 au Vietnam, sur **Helpeat-Test**, Micro à Singapour. Les jeux synthétiques de la recette précédente ont servi aux deux paliers. Le jeu de 1 000 a été chargé dans un schéma dédié, ce qui a permis de lire les deux publications testées sans basculer le pointeur utilisé par les essais nocturnes. Hồ Chí Minh comptait respectivement 180 et 900 fiches dans la zone testée. La demande commune était « Nhà hàng ấm cúng », en vietnamien, pour deux personnes le 22 décembre à 19 h. Une seule vague a été exécutée par combinaison de volume, variante et concurrence.

| Variante | Lecture de l’index | Travail partagé |
| --- | --- | --- |
| A | Lecteur de référence et index complet | Aucun |
| B | Index compact conçu initialement pour la découverte, réutilisé pour les deux libellés exacts d’ambiance testés en VI et FR | Aucun |
| C | Index complet | Lectures régionales identiques en vol au sein d’une instance Edge |
| D | Même index compact que B | Même mutualisation que C |

C et D gardent une lecture privée des termes et des exclusions. Seules les fiches régionales communes à la même publication, à la même langue et au même format sont mutualisées. La promesse de lecture disparaît dès qu’elle se termine. Les requêtes GPS suivent le parcours spatial existant. Les fiches détaillées et le contrôle final des invalidations restent propres à chaque recherche. B et D reviennent au format complet pour les critères culinaires ou combinés. Les résultats de compression en charge s’appliquent donc à la demande d’ambiance mesurée.

Les vagues ont utilisé la version Edge de test 1. Les contrôles d’équivalence et de retraits ont utilisé la version 2, qui renvoie les vrais identifiants synthétiques dans le diagnostic et s’arrête immédiatement si la lecture privée ne fournit aucune publication. Elle n’a pas servi aux mesures de charge. Les empreintes des deux lots déployés figurent dans le JSON. [Sonde hébergée](../../supabase/functions/helpeat-outing-qualification-abcd/index.ts) · [Lecteur partagé](../../supabase/functions/_shared/restaurant-light-v12-national-read.ts)

## Mesures hébergées

P50, P95 et max OK donnent les latences côté client des réponses réussies, en secondes. Le P95 utilise le rang supérieur de l’échantillon et peut être égal au maximum sur une petite vague. Max tous comprend aussi les échecs. Les appels SQL sont des appels RPC à PostgREST constatés par la sonde. Les volumes sont des octets décodés reçus de PostgREST, exprimés en mégaoctets décimaux. Les lignes avec succès partiels et HTTP 546 sous-estiment le travail total, car une invocation interrompue ne renvoie que le statut de la plateforme. Le tas JS max est le maximum des échantillons avant et après réponse, distinct du pic RSS. Dans le tableau, un volume affiché à zéro peut être inférieur à 0,005 Mo. Le JSON inclut les sous-mesures SQL et Edge ainsi que chaque tentative.

### 1 000 établissements

| Variante | Simult. | Réussites | P50 s | P95 s | Max OK s | Max tous s | RPC | Mo reçus | Tas JS Mo | Lectures partagées |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 1 | 1/1 | 0,72 | 0,72 | 0,72 | 0,72 | 3 | 3,23 | 18,74 | 0 |
| B | 1 | 1/1 | 0,53 | 0,53 | 0,53 | 0,53 | 3 | 2,08 | 16,08 | 0 |
| C | 1 | 1/1 | 0,61 | 0,61 | 0,61 | 0,61 | 4 | 3,23 | 21,86 | 0 |
| D | 1 | 1/1 | 0,50 | 0,50 | 0,50 | 0,50 | 4 | 2,08 | 21,96 | 0 |
| A | 10 | 10/10 | 3,31 | 3,74 | 3,74 | 3,74 | 30 | 32,27 | 45,38 | 0 |
| B | 10 | 10/10 | 2,60 | 2,65 | 2,65 | 2,65 | 30 | 20,83 | 34,94 | 0 |
| C | 10 | 10/10 | 2,37 | 2,51 | 2,51 | 2,51 | 33 | 20,96 | 27,07 | 7 |
| D | 10 | 1/10 | 1,92 | 1,92 | 1,92 | 2,63 | 3 | 1,61 | 26,96 | 1 |
| A | 25 | 5/25 | 16,70 | 16,97 | 16,97 | 16,97 | 35 | 16,13 | 29,43 | 0 |
| B | 25 | 11/25 | 24,02 | 24,15 | 24,15 | 24,15 | 50 | 24,33 | 29,54 | 0 |
| C | 25 | 20/25 | 10,73 | 11,27 | 11,30 | 11,88 | 65 | 40,30 | 27,07 | 15 |
| D | 25 | Arrêt | — | — | — | — | — | — | — | — |

À 10, B a réduit de 35 % les octets reçus par rapport à A avec le même nombre d’appels SQL. C a évité sept lectures régionales et réduit le volume de 35 %, avec trois RPC de plus au total en raison des lectures privées. À 25, B a gagné six réussites sur A mais la P95 de ses réussites a augmenté. Les neuf échecs de D à 10 et les cinq de C à 25 sont des HTTP 546.

### 5 000 établissements

| Variante | Simult. | Réussites | P50 s | P95 s | Max OK s | Max tous s | RPC | Mo reçus | Tas JS Mo | Lectures partagées |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 1 | 1/1 | 1,63 | 1,63 | 1,63 | 1,63 | 3 | 9,43 | 49,53 | 0 |
| B | 1 | 1/1 | 1,07 | 1,07 | 1,07 | 1,07 | 3 | 3,95 | 19,64 | 0 |
| C | 1 | 1/1 | 1,73 | 1,73 | 1,73 | 1,73 | 4 | 9,43 | 49,79 | 0 |
| D | 1 | 1/1 | 1,16 | 1,16 | 1,16 | 1,16 | 4 | 3,95 | 20,64 | 0 |
| A | 10 | 0/10 | — | — | — | 9,37 | 10 | 0 | 49,85 | 0 |
| B | 10 | 0/10 | — | — | — | 9,63 | 10 | 0 | 20,84 | 0 |
| C | 10 | 0/10 | — | — | — | 10,85 | 16 | 0 | 19,54 | 0 |
| D | 10 | 10/10 | 9,77 | 10,02 | 10,02 | 10,02 | 37 | 32,46 | 25,79 | 3 |
| A, B, C | 25 | Arrêt | — | — | — | — | — | — | — | — |
| D | 25 | 16/25 | 15,46 | 15,78 | 15,78 | 16,00 | 52 | 34,99 | 27,70 | 12 |

B et D ont réduit l’index d’environ **70 %** en solo, de 7,84 à 2,35 Mo. L’index et les fiches détaillées ensemble passent de 9,43 à 3,95 Mo, soit **58 %** de moins. Les 20 fiches détaillées représentent encore environ 1,60 Mo pour chaque recherche réussie. D a rejoint trois lectures régionales déjà lancées à 10, puis douze à 25. Son P95 de 10,02 s à 10 reste loin d’une réponse interactive rapide, et ses neuf échecs au palier suivant sont des HTTP 546.

## Origine des annulations et de la charge

- **PostgreSQL.** La sonde a relevé 57 annulations `57014` sur l’index et trois sur les fiches détaillées. Les RPC applicatives sont `helpeat_outing_national_index` et `helpeat_outing_national_details`, avec des copies homonymes préfixées `helpeat_abcd_` dans le jeu isolé de 1 000. Les quatre autres HTTP 503 sont des requêtes C à 5 000 dont le journal de réponse ne contient aucune annulation locale. Leur unique RPC privée avait abouti. Leur échec est cohérent avec une lecture régionale partagée qui échoue sur son appel initiateur.
- **Plan SQL.** L’index recompose à chaque lecture le JSON de la zone. À 5 000, il filtre 1 125 versions géographiques pour garder 900 fiches de la publication, contrôle les retraits et les invalidations, résout les propriétaires actifs des entrées lexicales, puis agrège les corps JSON ordonnés. La résolution lexicale reçoit 1 056 lignes et sa branche `owners` atteint environ 77 ms en temps inclusif. Le SQL dérivé du corps de la RPC a pris 554 ms avec le format complet et 237 ms avec le compact en exécution isolée. À 1 000, les deux observations sont 499 ms puis 69 ms, avec un effet de chauffe possible. Aucun bloc temporaire écrit n’a été observé dans ces quatre plans isolés. Le JSON contient le détail des nœuds. Le délai SQL PostgREST de 8 s a été conservé.
- **RPC et JavaScript.** Sur le test solo à 5 000, A → B donne 513 → 289 ms dans les RPC de catalogue côté SQL, 1 025 → 610 ms côté RPC, 117 → 74 ms pour lire les corps de réponse, 81 → 36 ms pour désérialiser le JSON, 242 → 199 ms pour présélectionner et environ 3 ms pour construire le prompt. Le temps RPC comprend plusieurs coûts, dont une attente de connexion non instrumentée séparément. L’écart entre chronos ne permet pas d’attribuer cette attente à un composant précis.
- **CPU Edge.** Les journaux recoupent 187 des 188 tentatives avec 20 workers et donnent un CPU cumulé médian de 1 206 ms par worker. Trois arrêts `CPUTime` ont été observés à 2 012, 2 106 et 2 262 ms. Treize workers ayant un journal de fin ont servi plusieurs variantes ou volumes. Le CPU par requête est indisponible et les 23 HTTP 546 signalent la limite de ressources, sans attribution CPU individuelle pour chacun. Cinq workers attribuables à D seul à 5 000 avaient une médiane de 398 ms et un maximum de 1 155 ms. La réutilisation des workers entre les vagues et l’échantillon d’une vague par cellule empêchent d’attribuer le revers de D à 1 000 à la compression seule. [Limites Edge](https://supabase.com/docs/guides/functions/limits) · [Statuts HTTP Edge](https://supabase.com/docs/guides/functions/status-codes)

Au total, 165 réponses ont fourni une instrumentation applicative, avec 399 RPC observées et 261,3 Mo reçus. La mutualisation a économisé 38 lectures régionales pour les réponses instrumentées. Ces totaux sont des planchers pour les vagues interrompues par Edge.

## Pertinence, retraits et protection des publications

- **OK.** Les 101 réponses de charge réussies ont la même empreinte de requête Terra que le lecteur A pour leur publication. Le classement des candidats, les menus, les preuves et les remarques dans cette requête sont ainsi vérifiés sans appeler le fournisseur.
- **OK.** Avec la version 2 de la sonde, les quatre variantes ont produit les mêmes identifiants ordonnés et la même empreinte de prompt sur huit comparaisons incluant l’ambiance VI et FR, la découverte, la combinaison culinaire et ambiance, le GPS, les exclusions cumulatives avec Place ID et les preuves V14. Deux contrôles concurrents avec des exclusions et des tailles de groupe différentes ont également retrouvé leurs réponses propres.
- **OK.** Trois changements explicites, appliqués et annulés uniquement dans la copie des 1 000 fiches, ont vérifié le retrait immédiat d’un restaurant désactivé, d’un établissement retiré et d’un plat invalidé. Le contrôle a retrouvé les 1 000 établissements actifs et aucune invalidation résiduelle. La sonde refuse les requêtes sans jeton et l’équivalence des anciennes protections du lecteur a été contrôlée.
- **OK.** Après la recette, le pointeur de publication et les quatre empreintes des commandes Cron de Helpeat-Test sont identiques à l’état initial. Les deux plans nocturnes étaient encore programmés. La sonde bloque les recherches d’essai de 16 h 28 à 17 h 12 UTC afin de protéger la clôture, la préparation finale et la bascule à 17 h 00 UTC. Les deux publications nocturnes sont suivies par la recette d’origine et demeuraient à observer lors de ce contrôle.
- **OK.** 152 tests sur les 12 fichiers serveur de la recherche, dont le rejeu des 12 scénarios archivés, et le contrôle de type Deno du lecteur et de la sonde.
- **Non vérifié.** Recette PWA et connexions utilisateurs réelles pour ce changement de lecteur. Le protocole n’exécute aucun appel Terra et les fichiers PWA restent hors du lot.

## Cache régional persistant proposé

L’index compact de B apporte le gain de volume le plus direct. La mutualisation de C et D amortit la lecture et la désérialisation quand les requêtes tombent dans le même worker. La prochaine variante à qualifier est **un index compact préparé dans des fragments immuables**, disponible même après redémarrage des workers. Un manifeste de publication peut contenir les clés et empreintes FR et VI par région ou cellule. Les fragments inchangés sont réutilisés par empreinte entre publications, avec une bascule de la référence au même moment pour les deux langues. La sélection spatiale existante détermine les cellules à lire et les frontières conservent leur couverture. Une recherche lit ce qui est déjà préparé.

Le service garde un contrôle d’accès live en amont de la sélection et un contrôle final des établissements et plats retenus, y compris pour une réponse mise en cache. Un retrait ou une invalidation suffit à masquer immédiatement la fiche ou le plat dans les fragments et les résultats. La lecture utilise des témoins groupés et ne devrait plus agréger les corps lourds hors de la phase de préparation. Les droits d’utilisateur, les GPS personnels, les souhaits, les exclusions et les résultats individuels restent propres à la requête. La version d’une session et ses exclusions survivent à la bascule de minuit. L’ancienne publication valide demeure disponible si la nouvelle est incomplète. En cas d’échec du contrôle live, le lecteur refuse de servir la donnée concernée.

Deux supports sont à qualifier sur le Micro existant. Une table de fragments précompilés réduit le travail de requête à des accès indexés, avec un coût résiduel sur PostgREST. Un stockage objet privé réduit aussi la pression sur PostgreSQL. Il exige une lecture serveur, un contrôle d’accès séparé et une mesure à froid et à chaud du trafic et du coût réel. La réutilisation en mémoire par clé de publication peut éviter les désérialisations dans un worker disponible. Aucune donnée privée ne doit être servie via une URL publique. [Conteneurs privés Supabase](https://supabase.com/docs/guides/storage/buckets/fundamentals) · [Contrôle d’accès Storage](https://supabase.com/docs/guides/storage/security/access-control)

Le dimensionnement **local**, sur les archives synthétiques des mêmes publications, a regroupé au plus 64 fiches par fragment et mesuré le gzip. À 5 000 établissements, dans la zone dense, l’index VI complet atteint 975 Ko compressés et le compact **155 Ko**, sur 15 fragments dont le plus gros atteint 12 Ko en compact. À 1 000, le compact atteint 31 Ko sur trois fragments. Les volumes FR sont comparables. La mesure exclut les droits dynamiques, l’hydratation des restaurants, la latence Storage et le coût du téléchargement. Aucun cache persistant n’a été activé dans cette recette.

## Coût et décision

L’estimation cumulée sous l’enveloppe de 72 heures passe de **6,12 à 6,39 USD HT**. Elle réserve 3 Go facturables supplémentaires à 0,09 USD/Go, au-delà des 261,3 Mo de lecture décodée observés dans le banc principal. Les 104,9 Mo chargés dans le schéma isolé correspondent à un trafic entrant. La copie de 1 000 fiches a ajouté environ 90,7 Mo d’espace PostgreSQL, avec un total mesuré de 488,3 Mo sur la base de test. Le coût facturé n’est pas encore disponible. Le projet Micro a été conservé avec zéro nouveau projet, zéro service supplémentaire et zéro appel IA. [Trafic Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/egress) · [Coût de calcul](https://supabase.com/docs/guides/platform/manage-your-usage/compute)

**Décision proposée.** Conserver l’index compact comme base et qualifier des fragments persistants avant toute nouvelle décision de déploiement. Rejouer ensuite les mêmes vagues avec une attribution des workers séparée par variante, en mesurant les lectures d’index et de fiches ainsi que les contrôles live. L’objectif d’entrée en recette reste zéro erreur par palier avec un prompt identique. Le lecteur rapide de production n’a pas été activé.
