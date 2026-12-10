# Catalogue commun Helpeat · Construction en parallèle

**Décision de déploiement.** La construction sur Supabase de production a abouti. La bascule des deux lecteurs est bloquée par un écart de contenu dans Daily. Le nouveau Cron est suspendu et la projection Daily existante continue à servir Helpeat. Aucune table supprimée et aucun appel IA payant.

## Construction et mesures

| Contrôle | Résultat |
|---|---|
| Installation additive | Migrations `20261210140553` et `20261210140654`. Les deux lecteurs étaient désactivés sur la projection commune. |
| Supabase Cron | Exécution PostgreSQL réelle par un rôle dédié, avec un délai de session de 45 s. Première construction en **19 849,8 ms**. Les trois cycles suivants ont duré **3 221,5 ms**, **6 915,6 ms** et **5 001,4 ms**. Les quatre passages ont réussi. |
| Cron Daily existant | Avant l'installation, 8 passages observés sur 15 minutes, 0 échec, moyenne **8 219,3 ms** et maximum **22 512,3 ms**. Pendant la coexistence, 4 passages, 0 échec, moyenne **4 629,6 ms** et maximum **8 925,8 ms**. Les volumes importés variaient d'un passage à l'autre. |
| Charge Supabase | Le résumé du tableau de bord affichait **16 % CPU**, **35 % disque**, **74 % RAM** et **20/60 connexions** pendant la fenêtre de contrôle. C'est un relevé ponctuel. La série du graphique CPU était indisponible, donc le pic du premier traitement et l'attribution de la charge restent indéterminés. |
| Isolation des transactions | Le premier passage a rendu la publication de base visible alors que le traitement des rapports était encore en cours. Les tests injectant une erreur de rapport, une erreur SQL non interceptée et un dépassement de délai ont été réalisés sur le banc isolé. |

## Parité des données et caches

- **Light V12 FR et VI.** Pendant un import, la comparaison des lignes stockées a trouvé 119 établissements contre 120 sur la source directe. Une fois la file vidée, les deux langues ont donné **120 établissements identiques**, y compris le référentiel de plats, avec **zéro établissement divergent** à la révision 5.
- **Daily.** La projection commune et les deux références, ancienne projection et reconstruction directe, comptaient chacune **65 établissements**. Le contrôle strict a échoué avec les files Daily vides. Les champs `specialtyImageUrl` et `specialtyImageSource` sont absents des 65 fiches projetées. L'ancienne projection a une image de spécialité renseignée pour 48 d'entre elles. L'écart porte aussi sur 19 entrées de plat de repli associées à une spécialité. Le générateur commun a repris une version du constructeur Daily antérieure à ces ajouts. Les ajouts sont présents dans la définition SQL active en production.
- **Caches.** Les deux révisions de publication ont évolué séparément pendant la construction. Le jeton Daily servi aux utilisateurs est resté celui de l'ancienne projection. Le retour sur chacun des lecteurs a été répété dans une transaction annulée, avec contrôle que l'autre lecteur reste sur la source précédente et que Daily récupère son jeton historique. La réutilisation du cache applicatif Light V12 à contenu identique a été vérifiée sur le banc isolé. Aucun appel de recherche IA n'a été envoyé en production pour la tester.

## État final et reprise

Les deux lecteurs restent sur leurs sources d'origine. Le pilote Light V12 C n'a reçu aucun déploiement Edge. La requête de clôture a confirmé que Daily sert toujours le catalogue et le jeton de l'ancienne projection. Les **120 établissements** de la projection commune, sa file et sa publication sont conservés pour la reprise. Les tables occupent **2 654 208 octets** au total, leur file était vide au dernier contrôle. Les paramètres Terra et les règles fonctionnelles existantes sont inchangés.

Pour reprendre la migration, intégrer dans le constructeur commun les champs d'image de spécialité et la logique du plat de repli présents dans le constructeur Daily actif. Étendre le test de parité à ces deux cas, reconstruire la projection en parallèle, vérifier la parité exacte sur les données vivantes et reprendre les contrôles avant toute bascule.

[Mesures structurées](deploiement-catalogue-commun-mesures.json) · [Catalogue commun, comparaison isolée](catalogue-mutualise.md)
