# Helpeat · Comparaison Light V12 C et D

La version D est prête pour des essais isolés sur la branche locale `test-light-v12-d`. Le modèle reste **GPT-6.1 Terra Medium** avec le format compact. La branche publique C et Helpeat Daily restent en service. Le protocole a utilisé **zéro appel IA payant**.

## Catalogue et décision culinaire

L’export de référence réunit le catalogue commun précalculé et les preuves de menus dans la même transaction en lecture seule. Le constructeur D ajoute une section `culinaryD` à chaque établissement d’une copie du catalogue. La recherche consomme cette copie précalculée en une lecture. La classification n’effectue aucune requête SQL par recherche et les données sources sont conservées.

- Une spécialité est confirmée lorsque le nom, la spécialité enregistrée ou une catégorie explicite établit l’identité du restaurant. Une seconde spécialité peut être confirmée avec ses propres preuves. Un intitulé concurrent rend incertain un classement plus large reposant sur la seule catégorie.
- Un plat, une rubrique de menu ou la proportion de plats d’une famille montre une disponibilité. La confirmation d’une spécialité demande un signal sur l’établissement. La fiche conserve les preuves de nom, de catégorie, de spécialité, de menu et de contradiction.
- Pour une recherche de spécialiste, seules les spécialités confirmées passent à la présélection. Les horaires et la zone restent appliqués. Les candidats admissibles conservent le classement HOME Reviews et les souhaits de la version C.
- Pour une recherche de plat identifié, le restaurant doit proposer le plat ou une variante documentée. Les menus restent complets. Les positions de plats pertinents sont transmises à Terra, puis contrôlées sur la réponse et à l’affichage. Les références hors menu ou hors sujet sont retirées sans substitution ni second appel.
- Une recherche de découverte sans objectif culinaire identifiable utilise la présélection C. Le test vérifie aussi l’identité de la requête envoyée au fournisseur. Le cache D est isolé dans `menu-v14-d-1`.

## Spécialités vérifiées

| Établissements ou cas | Résultat D | Preuve déterminante |
|---|---|---|
| Mai Hương, JJ Seafood, Lương Sơn Cảng, I Restaurant et Hải Sản Thanh Sương | Fruits de mer confirmés | Catégorie explicite et, selon l’adresse, nom et plats documentés. |
| Green Home, Johnny Steak House, Goen, Nem Nướng A Long, Bánh Canh Cua T&N, Bánh Canh Tôm Tít Thiên Ân et Cơm Niêu Thiên Lý | Spécialisation fruits de mer non démontrée | Les plats à base de poisson ou de crustacés ne suffisent pas. Plusieurs adresses présentent une autre spécialité. |
| Bánh Canh Ghẹ Cô Ba | Fruits de mer incertains | La catégorie fruits de mer coexiste avec une identité et une spécialité enregistrée de bánh canh. |
| Nhà hàng Cảm Động | Fruits de mer incertains | Catégories vietnamienne et fruits de mer, plats de fruits de mer présents, spécialité enregistrée **Bún chả Hà Nội**. |
| The Home Pizza et Johnny Steak House | Pizza et steak respectivement confirmés | Identité explicite du restaurant dans son nom. |
| MaXi’s | Pizza et steak confirmés | Deux catégories explicites et des plats distincts dans chaque famille. |
| Pinsa De Roma | Pinsa confirmée | Nom, spécialité et plats de pinsa. |
| Smoky Pit | BBQ confirmé, steakhouse incertain | Le nom annonce le BBQ. La catégorie steak et le steak sur la carte établissent une offre secondaire. |
| Kerala Palace | Plats végétariens confirmés | Rubrique `VEG CURRIES` liée aux plats correspondants et plats carnés également présents. |
| Phở Hát Giang | Phở confirmé | Nom, catégorie et spécialité enregistrée, avec un seul plat dans le catalogue. |

Pour la recherche 42, seul Lương Sơn Cảng reste éligible à 07 h 00 parmi ces cinq spécialistes. Ses horaires sont inconnus. Les cinq sont retenus à 12 h 00 et à 19 h 00. Une recommandation de fruits de mer n’établit jamais la fraîcheur du service en cours.

## Plats et cas limites

- **Pepperoni** correspond à une pizza chez The Home Pizza grâce au libellé de sa ligne originale `Pepperoni Pizza`.
- **Paneer Butter Masala** est rattaché à `VEG CURRIES` dans le menu actif de Kerala Palace. **Hamburger chay** est une option végétarienne explicitement publiée chez Hủ Tiếu Khô Chay.
- **Phở bắp bò** et **Phở gầu bò** ont chacun une ligne originale et leur variante documentée de **Phở** chez Phở Hạnh Phúc.
- **Phở Steak + Đuôi** demeure un phở. Une demande de steak en plat ne récupère pas cette position à partir du mot « steak » de sa ligne originale.
- **Margherita** est rattachée à la pizza chez Bottega 26 par sa rubrique originale `CLASSIC PIZZA`. Une margherita explicitement publiée en pinsa garde cette famille.
- **Bánh mì** au libellé générique de Bánh Mì Phan regroupe des recettes végétales et carnées. Les preuves d’une recette végétarienne de ce groupe ne sont pas appliquées à la référence générique.

Le lien avec une ligne originale exige le même établissement et lieu Google, la publication active V14, le même identifiant de plat et un numéro de ligne présent dans l’offre. Une collision de libellés entre deux plats ou plusieurs enregistrements de publication écarte l’enrichissement ambigu. Les surcharges de nettoyage sans lien de preuve garanti conservent leur carte affichée et la classification prudente par libellé.

## Protocole et reproductibilité

Le rejeu couvre les sept scénarios C archivés et les trois horaires de la recherche 42. Les deux versions reçoivent la même copie du catalogue et le même contexte par scénario. Le contexte du nº 42 utilise la zone Nha Trang, le point GPS historique étant indisponible. Les sélections de plats proviennent des réponses C conservées. Les noms d’établissement archivés sont rapprochés uniquement lorsqu’ils désignent un seul candidat. Les positions des plats sont contrôlées dans son menu actuel. Les données de comparaison ne contiennent ni GPS personnel ni rapport d’avis brut.

Les archives disponibles contiennent **129 sélections de plats** sur les sept scénarios C. Le lot exact de 32 n’a pas pu être isolé dans ces archives. Les 129 sélections ont été rejouées. D en conserve **99**. Les **30** autres appartiennent à des restaurants qui ne figurent plus dans sa présélection. Le test ciblé vérifie séparément la suppression des positions hors sujet, inexistantes et dupliquées.

Le SQL `scripts/sql/light-v12-d-source-evidence.sql` produit l’instantané. Le script `scripts/compare-light-v12-d.ts` précalcule D, recharge le fichier de projection et rejoue les recherches avec un fournisseur simulé. L’instantané brut et la projection interne sont conservés sous `supabase/.temp`, hors Git.

Les tokens d’entrée sont estimés localement avec `o200k_base` sur les instructions, le contexte et le schéma. Les tokens de sortie correspondent au JSON simulé. Les temps totaux mesurent le traitement local avec ce fournisseur simulé. Le coût est une estimation au tarif standard hors cache de 1 USD par million de tokens d’entrée et 5 USD par million de tokens de sortie. La latence du fournisseur et le raisonnement facturé de D restent à mesurer lors d’un essai autorisé. [Tarifs GPT‑6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

## Résultats C → D

| Scénario | Candidats | Tokens d’entrée estimés | Tokens de sortie simulés |
|---|---:|---:|---:|
| Hải sản | 8 → 5 | 6 845 → 5 645 | 300 → 189 |
| Pizza | 9 → 6 | 8 988 → 6 060 | 331 → 226 |
| Steak | 15 → 12 | 15 001 → 12 997 | 364 → 257 |
| Món Nhật | 8 → 5 | 8 485 → 6 615 | 296 → 189 |
| Món chay | 5 → 6 | 4 527 → 6 512 | 183 → 224 |
| Sans catégorie précise | 11 → 11 | 9 079 → 9 079 | 372 → 372 |
| Multicritère | 11 → 5 | 9 370 → 5 812 | 335 → 189 |
| Recherche 42 · 07 h 00 | 20 → 1 | 11 357 → 1 995 | 259 → 41 |
| Recherche 42 · 12 h 00 | 8 → 5 | 6 798 → 5 616 | 300 → 189 |
| Recherche 42 · 19 h 00 | 8 → 5 | 6 798 → 5 616 | 300 → 189 |
| **Total** | **103 → 61** | **87 248 → 65 947** | **3 040 → 2 065** |

Sur les dix scénarios, D réduit le volume de requêtes de **322 609 à 246 364 octets** et les tokens d’entrée estimés de **24,4 %**. La médiane de présélection locale passe de **643 à 219 ms** et celle du traitement total simulé de **657 à 230 ms**. Le coût estimé des dix requêtes simulées passe de **0,10245 à 0,07627 USD**, soit **−25,6 %**, sans consommation réelle. Chaque durée de scénario est la médiane de cinq exécutions alternant C et D. Les listes, exclusions, plats et mesures par scénario figurent dans le [détail JSON](./comparaison.json).

Pour « Món chay », D élargit le choix grâce aux plats de la rubrique végétarienne de Nhà hàng Nha Trang xưa. Le contexte transmis augmente dans ce cas. Pour « Món Nhật », le teriyaki documenté reste éligible comme préparation japonaise, tandis qu’une alternative ne servant que des plats coréens sort de la présélection. La recherche sans catégorie conserve le même classement et les mêmes données envoyées.

La copie du catalogue, révision **6**, a été lue le 11 décembre 2026 à **08 h 38, heure du Vietnam**. Elle contient **121 établissements**. L’extraction rattache des preuves V14 à **103 publications** et **2 222 positions de plats en vietnamien**. La projection D ajoute environ **0,97 Mo** au catalogue interne et sa construction a pris environ **3 s** sur le poste de test. Les preuves sources détaillées restent hors de la requête Terra.

## Non-régression et état de livraison

**62 tests ciblés réussis** dans quatre fichiers. Ils couvrent C, le lecteur SQL, les requêtes bilingues, les horaires et la zone, l’identité de publication, le cache séparé, les groupes de recettes mixtes et le contrôle après réponse. Les deux points d’entrée Edge passent le contrôle des types Deno. Le rejeu historique de C, avec la configuration D désactivée, reproduit octet pour octet le rapport de la livraison précédente.

D est sélectionnable uniquement dans le gestionnaire de test local. Le catalogue de production, la version C publique, les fonctions Daily et son cache sont intacts. L’activation et le raccordement de D au rafraîchissement du catalogue de production attendent une validation distincte.
