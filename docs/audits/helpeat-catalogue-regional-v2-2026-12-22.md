# Helpeat · Catalogue régional précalculé V2

Référence du lecteur précédent. [Recette hébergée A/B/C/D, 71aaa42](https://github.com/ngpcao-spec/home-reviews-demo/blob/71aaa429fbe6955485b0d035234ffb470f2b54ea/docs/audits/helpeat-lecteurs-abcd-2026-12-21.md)

**Storage est le meilleur candidat pour la suite de la qualification. La mise en production reste KO.** B passe 25 recherches simultanées sans erreur à 1 000 établissements et 10 à 5 000. Son palier suivant s’arrête sur des limites Edge dans les deux cas. A s’arrête un palier plus tôt sur chaque volume.

## Architecture comparée

Les deux variantes appliquent le classement E aux mêmes candidats et construisent la même requête Terra Medium. Les fragments contiennent l’index intégral pour les demandes culinaires, une représentation adaptée à la découverte, et les fiches détaillées déjà mises en forme. La lecture sélectionne les mêmes versions d’établissement dans les mêmes zones et boîtes GPS. Les horaires, le calcul de distance, les exclusions par établissement et Place ID et la limite de 20 candidats sont conservés.

**A** sert le gzip préparé depuis PostgreSQL par lots de références. La base transmet les blocs encodés en base64. **B** sert les mêmes octets compressés dans un conteneur Storage privé, par groupes de quatre téléchargements maximum dans une même phase. Dans les deux variantes, PostgreSQL garde le routage par publication, les exclusions et le lexique propres à la requête, ainsi que les contrôles d’accès et de retrait. Les documentations de menus et les rapports ne sont plus agrégés comme un gros JSON à chaque recherche ordinaire.

Le compilateur regroupe les établissements en cellules géographiques. La taille cible est de 384 entrées pour l’index et de 256 pour les fiches détaillées. Une limite d’octets découpe les fragments trop grands. Les empreintes de composants déterminent les fragments à réutiliser et les octets compressés ont une identité de contenu. Le cache Edge borne sa pondération à **40 Mio** et le nombre de fragments en mémoire à 72 par instance. Cette pondération est une estimation, distincte du tas mesuré. Les lectures simultanées du même fragment peuvent partager la décompression dans une instance.

Les fragments partagés contiennent des données de catalogue et des synthèses déjà expurgées. Les rapports sources, identifiants d’avis, coordonnées de l’utilisateur, souhaits, exclusions, droits individuels et coordonnées de contact sont hors des fragments. Le statut d’un établissement et les invalidations de plats sont contrôlés en direct, y compris avec un fragment déjà en mémoire. Le contact public de la fiche est rechargé à part pour la sélection. Une perte de contrôle ou un fragment invalide ferme la lecture. Un menu masqué par une invalidation explicite utilise la lecture filtrée existante.

Le manifeste indépendant ne devient utilisable qu’une fois les deux langues prêtes. L’identifiant de publication reste celui du catalogue national. Une recherche déjà liée à une publication valide conserve sa version. Une recherche sans version peut lire la dernière publication régionale prête et encore valide. À la mise en service, la vérification de disponibilité des fragments doit s’inscrire avant la bascule atomique de minuit, de façon à conserver la publication nationale précédente si une préparation échoue. Les Cron existants ont gardé leur configuration pendant la recette.

## Validation locale

Les 152 tests serveur ont réussi, avec les 12 scénarios archivés. Le contrôle de type Deno du lecteur, du compilateur et de la sonde a réussi. Les 30 comparaisons entre le lecteur actuel et A/B sur les deux volumes ont donné les mêmes candidats, le même ordre, la même empreinte du prompt et la même empreinte des fiches et preuves visibles. Le rejeu couvre les demandes culinaires FR et VI, les critères combinés, le GPS sur une frontière de cellule, les exclusions cumulatives et une zone vide.

Les contrôles locaux ont établi que les deux langues continuent à lire la dernière version prête lors d’une publication incomplète. La bascule FR/VI, la conservation d’une session antérieure et le retour de publication ont été rejoués dans une transaction locale annulée. Les tests de retrait avec cache déjà chargé, d’objet corrompu, de contrôle SQL indisponible, de contrôle final divergent et de version inexistante ont réussi.

À 1 000 établissements, le précompilateur a produit 102 fragments FR et VI en 6,5 s, soit 68 objets uniques après dédoublonnage. À 5 000, il a produit 164 fragments en 32,9 s et 107 objets uniques. Le rejeu sans changement a réutilisé tous les fragments en environ 13 et 62 ms. Dans la simulation d’un changement d’image pour un restaurant, seuls les deux fragments de détail FR et VI ont été reconstruits.

Avec les mêmes données de 5 000 établissements, le regroupement a ramené une recherche froide représentative de 14 à 9 lectures de fichiers en local. Le coût est un peu plus de données à l’hydratation quand un fragment contient des fiches voisines. Dans le dernier rejeu local, A et B ont répondu à froid en 801 et 654 ms de médiane, puis en 464 et 517 ms avec toutes les lectures couvertes par la mémoire. Ces temps incluent le calcul sur le poste et excluent le réseau Edge/Storage. Les groupes locaux contiennent au plus trois mesures par condition.

## Recette hébergée sur Helpeat-Test

Après la publication nocturne et après 00 h 12 au Vietnam, l’essai a utilisé exclusivement Helpeat-Test, Micro à Singapour. Les publications archivées de 1 000 et 5 000 établissements ont été réutilisées dans l’ordre croissant. Chaque variante dispose de son propre worker Edge. Les deux routes ont été redéployées avec le même bundle avant de passer à 5 000 pour isoler les volumes. Le chargement des objets et le lecteur de référence passent par une troisième sonde réservée à la préparation.

Le scénario de charge est « Nhà hàng ấm cúng » à Hồ Chí Minh pour deux personnes. À froid, le cache mémoire Edge est contourné. Les deux lignes avec cache à 1 et 10 évaluent aussi la réutilisation et les effets de chauffe. Une ligne avec le cache activé peut avoir des défauts de cache sur une instance neuve. L’état du cache réseau Storage est renseigné quand le fournisseur renvoie son indicateur. Le protocole a arrêté la montée de chaque variante dès le premier palier avec des échecs.

La référence directe, mesurée une fois par volume sur la même publication, lit 3,23 Mo à 1 000 et 9,43 Mo à 5 000, en 0,78 s et 1,87 s côté client. Les comparaisons d’équivalence utilisent aussi les autres scénarios locaux et hébergés.

**197 réussites sur 262 tentatives** et 65 HTTP 546. Les colonnes P50, P95 et max portent sur les succès. Le max tous inclut les échecs. Les RPC et les requêtes objet sont des totaux observés. Les volumes sont des Mo décodés moyens par réponse instrumentée. Les lectures interrompues ne fournissent pas leurs compteurs, de sorte que les totaux sont des planchers. La dernière colonne indique fragments en mémoire, lectures partagées en cours et chargements.

| Restaurants | Variante | Simult. | Cache | Succès | P50 s | P95 s | Max OK s | Max tous s | RPC | GET objet | PG Mo | Storage Mo | Tas JS max Mo | Mémoire/partage/chargement |
| ---: | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1000 | A | 1 | Froid | 1/1 | 0,47 | 0,47 | 0,47 | 0,47 | 5 | 0 | 0,440 | 0,000 | 18,2 | 0/0/5 |
| 1000 | A | 1 | Cache activé | 1/1 | 0,42 | 0,42 | 0,42 | 0,42 | 5 | 0 | 0,440 | 0,000 | 18,3 | 0/0/5 |
| 1000 | A | 1 | Répétition | 1/1 | 0,28 | 0,28 | 0,28 | 0,28 | 3 | 0 | 0,012 | 0,000 | 19,5 | 5/0/0 |
| 1000 | B | 1 | Froid | 1/1 | 0,53 | 0,53 | 0,53 | 0,53 | 3 | 5 | 0,012 | 0,321 | 17,2 | 0/0/5 |
| 1000 | B | 1 | Cache activé | 1/1 | 0,40 | 0,40 | 0,40 | 0,40 | 3 | 5 | 0,012 | 0,321 | 17,6 | 0/0/5 |
| 1000 | B | 1 | Répétition | 1/1 | 0,22 | 0,22 | 0,22 | 0,22 | 3 | 0 | 0,012 | 0,000 | 18,2 | 5/0/0 |
| 1000 | A | 10 | Froid | 10/10 | 1,53 | 1,55 | 1,55 | 1,55 | 50 | 0 | 0,440 | 0,000 | 53,8 | 0/0/50 |
| 1000 | A | 10 | Cache activé | 10/10 | 1,03 | 1,04 | 1,04 | 1,04 | 32 | 0 | 0,054 | 0,000 | 22,8 | 0/45/5 |
| 1000 | A | 10 | Répétition | 10/10 | 0,78 | 0,80 | 0,80 | 0,80 | 30 | 0 | 0,012 | 0,000 | 28,7 | 50/0/0 |
| 1000 | B | 10 | Froid | 10/10 | 1,23 | 1,25 | 1,25 | 1,25 | 30 | 50 | 0,012 | 0,321 | 62,1 | 0/0/50 |
| 1000 | B | 10 | Cache activé | 10/10 | 0,76 | 0,82 | 0,82 | 0,82 | 30 | 0 | 0,012 | 0,000 | 36,7 | 50/0/0 |
| 1000 | B | 10 | Répétition | 10/10 | 1,00 | 1,01 | 1,01 | 1,01 | 30 | 10 | 0,012 | 0,064 | 21,2 | 0/40/10 |
| 1000 | A | 25 | Froid | 6/25 | 1,57 | 1,61 | 1,61 | 2,15 | 30 | 0 | 0,440 | 0,000 | 38,0 | 0/0/30 |
| 1000 | B | 25 | Froid | 25/25 | 2,29 | 2,32 | 2,32 | 2,32 | 75 | 125 | 0,012 | 0,321 | 94,6 | 0/0/125 |
| 1000 | B | 25 | Cache activé | 25/25 | 1,76 | 1,95 | 1,95 | 1,95 | 75 | 10 | 0,012 | 0,026 | 30,9 | 67/48/10 |
| 1000 | B | 50 | Froid | 24/50 | 2,81 | 3,16 | 3,30 | 3,33 | 72 | 120 | 0,012 | 0,321 | 89,3 | 0/0/120 |
| 5000 | B | 1 | Froid | 1/1 | 1,21 | 1,21 | 1,21 | 1,21 | 3 | 9 | 0,051 | 1,548 | 39,7 | 0/0/9 |
| 5000 | B | 1 | Cache activé | 1/1 | 1,18 | 1,18 | 1,18 | 1,18 | 3 | 9 | 0,051 | 1,548 | 37,7 | 0/0/9 |
| 5000 | B | 1 | Répétition | 1/1 | 1,16 | 1,16 | 1,16 | 1,16 | 3 | 9 | 0,051 | 1,548 | 39,6 | 0/0/9 |
| 5000 | A | 1 | Froid | 1/1 | 1,15 | 1,15 | 1,15 | 1,15 | 5 | 0 | 2,115 | 0,000 | 37,5 | 0/0/9 |
| 5000 | A | 1 | Cache activé | 1/1 | 1,14 | 1,14 | 1,14 | 1,14 | 5 | 0 | 2,115 | 0,000 | 37,6 | 0/0/9 |
| 5000 | A | 1 | Répétition | 1/1 | 1,30 | 1,30 | 1,30 | 1,30 | 5 | 0 | 2,115 | 0,000 | 37,6 | 0/0/9 |
| 5000 | B | 10 | Froid | 10/10 | 2,80 | 2,87 | 2,87 | 2,87 | 30 | 90 | 0,051 | 1,548 | 119,4 | 0/0/90 |
| 5000 | B | 10 | Cache activé | 10/10 | 1,82 | 2,05 | 2,05 | 2,05 | 30 | 27 | 0,051 | 0,464 | 44,2 | 17/46/27 |
| 5000 | B | 10 | Répétition | 10/10 | 1,60 | 1,65 | 1,65 | 1,65 | 30 | 9 | 0,051 | 0,155 | 44,3 | 81/0/9 |
| 5000 | A | 10 | Froid | 6/10 | 2,43 | 2,64 | 2,64 | 4,44 | 30 | 0 | 2,115 | 0,000 | 66,3 | 0/0/54 |
| 5000 | B | 25 | Froid | 9/25 | 4,35 | 4,38 | 4,38 | 5,18 | 27 | 81 | 0,051 | 1,548 | 170,0 | 0/0/81 |

Les phases suivantes sont restées hors campagne après le premier échec. À 1 000, A s’arrête à 25 et B à 50. À 5 000, A s’arrête à 10 et B à 25, tous deux à froid.

Sur les réussites froides à 5 000 établissements, B ramène la lecture PostgREST de 2,115 à 0,051 Mo par recherche, soit **−97,6 %**, avec trois RPC au lieu de cinq. Le total PostgREST et Storage descend de 2,115 à 1,599 Mo, soit environ **−24 %**. À 1 000, le P95 à 10 simultanées passe de 1,55 s avec A à 1,25 s avec B. À 5 000, B réussit les trois vagues de 10 et descend de 2,87 s à froid à 1,65 s à la répétition avec cache. A réussit 6 sur 10 à froid. Le P95 de ses seules réussites est de 2,64 s.

À 5 000 et dix recherches, les médianes à froid de B sont de 0,97 s de SQL dans les RPC instrumentées, 1,20 s de temps cumulé de téléchargement Storage, 0,32 s de décompression cumulée et 0,16 s de présélection. Sur la répétition du cache, elles passent à 0,82 s de SQL et 0,14 s de présélection, avec des médianes de zéro pour les téléchargements et la décompression. A mesure 0,89 s de SQL sur ses six réponses froides réussies au même palier. Le temps SQL résiduel du routage et des gardes reste sensible à la concurrence. Le cumul des opérations parallèles peut dépasser leur temps sur le chemin critique. Les mesures par vague figurent dans le JSON.

Le plus haut échantillon de tas JavaScript est de 170 Mo pour B, à 5 000 établissements et 25 requêtes à froid. La mesure couvre le tas déclaré par les invocations qui ont répondu. Les erreurs de charge observées sont toutes des 546 de la plateforme. La sonde et la recherche ciblée dans les journaux PostgreSQL ont enregistré zéro annulation SQL V2.

Les journaux Edge fournissent 36 observations de fin de worker, dont sept fins `CPUTime` comprises entre 2 001 et 2 774 ms. Ces valeurs cumulent le travail du worker, avec ses requêtes de chauffe et ses contrôles fonctionnels éventuels. Le CPU par requête était indisponible. [Limites des fonctions Edge](https://supabase.com/docs/guides/functions/limits) · [Code HTTP 546](https://supabase.com/docs/guides/functions/status-codes)

| Restaurants | Variante | Workers observés | Fins CPUTime | CPU P50 ms | CPU P95 ms | CPU max ms |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 000 | A | 7 | 1 | 239 | 2 180 | 2 180 |
| 1 000 | B | 11 | 2 | 1 074 | 2 030 | 2 030 |
| 5 000 | A | 6 | 1 | 1 032 | 2 236 | 2 236 |
| 5 000 | B | 12 | 3 | 1 507 | 2 774 | 2 774 |

## Contrôles, coût et décision

Les 24 contrôles hébergés ont donné le résultat attendu. Deux refus sans jeton par volume et dix réponses conformes par volume couvrent le locataire privé, les recherches GPS, la cuisine avec ambiance, le français, la découverte et les exclusions cumulatives. Les 197 réponses réussies de la campagne ont gardé les mêmes candidats ordonnés, prompts et fiches préparées que le lecteur de référence pour leur publication.

Les sept contrôles supplémentaires sur la copie des 1 000 restaurants ont validé le retrait d’un restaurant, la révocation, une invalidation de plat avec fragments en mémoire, la restauration et l’indépendance des critères de deux recherches simultanées. Les deux retraits ont également été validés en local avec le cache chargé. Après restauration de la copie hébergée, les 1 000 restaurants sont actifs et aucune invalidation de test ne reste. Les tentatives de téléchargement public du bucket ont été refusées en HTTP 400. Les cinq RPC V2 sont inaccessibles aux rôles anonymes et aux utilisateurs JWT ordinaires.

Les quatre commandes Cron et le pointeur de publication de Helpeat-Test sont identiques avant et après la recette. La première publication nocturne de 5 000 restaurants a réussi à minuit le 22 décembre au Vietnam, avec huit changements tardifs. La deuxième reste programmée pour le 23 décembre. La recette ne touche aucune application de production ni le pilote indépendant du job 37.

La recette utilise le Micro et le service Storage du projet Helpeat-Test existant. Les 175 objets privés représentent 18,04 Mo compressés. Les tables et index PostgreSQL du prototype occupent 29,47 Mo. Les deux supports ont été conservés ensemble pour les comparer. Chaque installation finale pourrait garder un seul support.

Les 262 requêtes de charge ont reçu 31,02 Mo de PostgREST et 61,12 Mo de Storage, soit 92,14 Mo instrumentés. Les invocations arrêtées par Edge ne renvoient pas leur compteur. Le prévisionnel leur a attribué une réserve de 12 Mo par tentative. À partir de 6,39 USD HT déjà provisionnés, le plafond atteint pendant les vérifications avant vagues est de 6,48 USD HT. En réservant 0,03 USD pour les derniers contrôles, le cumul estimé est **6,51 USD HT**, sous le plafond de 10 USD HT. La facturation réelle n’était pas disponible. Aucun appel IA payant, aucun nouveau projet et aucun changement de puissance. [Trafic et tarifs Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/egress)

Retenir B pour la prochaine qualification, avec les mêmes contrôles live et le cache borné. Le volume SQL et le taux de réussite progressent, tandis que le temps SQL résiduel du lexique et des droits reste sensible à la concurrence. La priorité est la maîtrise des démarrages à froid Edge. La mutualisation des téléchargements et décompressions doit s’appliquer aux lectures identiques déjà en cours, le poids des fragments décodés doit rester borné par worker, et l’optimisation du lexique doit être mesurée séparément avec le même classement.

Avant mise en service, rejouer 25 recherches simultanées à 5 000 et 50 à 1 000, à froid et avec cache, avec zéro échec et les mêmes preuves. Vérifier aussi la génération autonome des fragments avant le verrou de minuit et le nettoyage borné des objets devenus inutiles après expiration des sessions. Le premier dépôt des objets privés de 1 000 fiches a été repris après correction du chemin du certificat TLS côté lanceur Windows. Les 68 objets ont été réutilisés et aucun doublon n’a été détecté. Le lecteur public reste inchangé.

[Résultats JSON](helpeat-catalogue-regional-v2-2026-12-22.json) · [Préparation des fragments](../../scripts/helpeat-outing-regional-v2-build.ts) · [Sonde de qualification](../../supabase/functions/helpeat-outing-regional-v2-qualification/index.ts)
