# Catalogue commun Helpeat · Correction et bascule

**État en production.** Light V12 C est passé en premier sur le canal pilote avec Terra Medium, puis Daily a basculé avec Terra Low. Les deux lecteurs utilisent le catalogue commun. La projection Daily historique et son Cron restent actifs pendant la stabilisation. Aucune ancienne table supprimée et aucun appel IA payant pour les contrôles.

## Correction

La migration `20261210144209` a utilisé la définition de `private.helpeat_build_catalog_projection(uuid[])` lue dans PostgreSQL de production. Le script d'installation vérifie l'empreinte des définitions sources avant de les modifier. Il extrait un constructeur Daily canonique utilisé par les deux projections, avec les champs `specialtyImageUrl` et `specialtyImageSource`, la règle d'éligibilité des plats de repli, les prix et les identifiants. Les faits tarifaires ont aussi un seul constructeur. La projection commune lui fournit les offres V14 qu'elle a déjà lues pour Light V12. La mise à jour d'une image couvre également les spécialités documentées et nommées.

## Vérifications

| Contrôle | Résultat |
|---|---|
| Construction et file d'attente | **40 mises à jour** en attente au départ et file vide après la reconstruction en **5 941,5 ms**. Le premier essai de bascule Light V12 a été refusé par le contrôle SQL après l'arrivée de **34 nouveaux événements de rapports**. Le lot a été traité sans erreur et la comparaison bloquante a ensuite autorisé la bascule. |
| Daily | Égalité JSON stricte avec l'ancienne projection et avec la reconstruction directe. **65 établissements, 691 plats, 48 images de spécialité, 55 images de plats et 159 plats avec prix**. Les deux champs d'image de spécialité sont présents partout. Aucun identifiant de plat manquant. |
| Plats de repli | La projection et la référence de production sont identiques. Aucun plat marqué `specialtyFallback` sur cet instantané après application du filtre actif. Le test isolé a vérifié un cas éligible et sa conservation à l'identique. |
| Light V12 | Parité exacte avec la source directe en français et en vietnamien, y compris le référentiel des plats. Après bascule, la RPC réservée au serveur a renvoyé la projection pour les deux langues, avec **121 établissements, 121 photos renseignées et tous les identifiants présents**. |
| Cache et accès | Jeton Daily conservé à la bascule, contenu vérifié à l'identique. Le pilote Edge v7 renvoie `retained-review-ratings-v1:compact_v1:menu-v14-c-2` et refuse l'accès sans session avec HTTP 401. La réutilisation effective du cache Light V12 à données identiques et l'indépendance des clés ont été exercées avec le gestionnaire Edge sur le banc isolé. Aucun scénario de recherche payant déclenché en production. |
| Dernier contrôle | Les deux lecteurs communs étaient actifs, les deux files vides et le catalogue Daily servi égal à l'ancien. Les trois cycles Cron observés depuis la reconstruction ont réussi. Le dernier a duré **19,4 ms**, file vide. Le relevé ponctuel Supabase affichait **16 % CPU**, **36 % disque**, **64 % RAM**, état `Healthy`. |
| Non-régression et rollback | **36 tests ciblés** et contrôle de types Deno réussis. Les deux retours arrière ont été répétés indépendamment dans une transaction annulée sur Supabase, puis les deux lecteurs actifs ont été revérifiés. |

Le pilote utilise l'URL existante et l'autorisation des comptes pilotes. Le déploiement Edge a porté seulement sur `restaurant-light-v12-test`. Les lectures des photos ont été vérifiées dans les données publiées. Les contrôles n'incluent pas un nouveau parcours Google sur iPhone ni un rendu visuel de chaque image.

## Retour arrière

- Light V12 pilote revient instantanément sur la source directe via `select private.helpeat_common_set_reader('outing',false)`. La configuration C continue à s'appliquer sur le pilote.
- Daily revient à la projection historique via `select private.helpeat_common_set_reader('daily',false)`. Son job de mise à jour reste actif. Vérifier son égalité à la référence directe avant un retour et la rattraper si elle est en retard.

[Pilote Helpeat](https://ngpcao-spec.github.io/helpeat/pilot-v12/) · [Mesures JSON](catalogue-commun-bascule-mesures.json) · [Générateur du correctif SQL](../../scripts/prepare-helpeat-common-repair.mjs)
