# Helpeat · Benchmark réel Light V12 C/D

Les dix appels GPT-6.1 Terra Medium ont abouti, pour **0,11425550 USD estimés** sur un plafond de 0,50 USD. D distingue mieux la spécialisation d’un établissement de la présence d’un plat au menu. Le gain est particulièrement visible pour les crevettes grillées. Deux suggestions de homard dans ce scénario restent à distinguer des crevettes au sens strict.

## Contrôles avant les appels

- **Green Home et Goen** étaient éligibles pour « Tôm nướng » grâce aux entrées du menu actif `GRILLED PRAWNS` et `Grilled Prawns with Rich Bisque Sauc`. Pour « Hải sản tươi », leur spécialisation fruits de mer n’était pas confirmée.
- **Les 30 exclusions archivées** sont justifiées selon les critères des requêtes archivées et la règle validée de spécialisation pour « Hải sản tươi ». Six sélections concernaient des restaurants déjà absents du rejeu C sur l’instantané commun. Les quatre sélections de Green Home et MaXi’s discutées dans le scénario multicritère sont écartées parce que sa formulation commence par « Hải sản tươi ». Le contrôle distinct « Nhà hàng có hải sản, yên tĩnh, có máy lạnh » conserve les deux établissements. [Audit des exclusions et correctif](correction-audit.md)
- **Les six scénarios de négation** ont été contrôlés hors ligne. Les demandes mixtes conservent le critère positif et l’exclusion. Les cinq témoins sans critère culinaire produisent les mêmes requêtes et résultats simulés en C et D. [Résultats des contrôles](correction-comparaison.json)

## Protocole et budget

Chaque paire utilise le même instantané HOME Reviews V14, révision 6, la zone de Nha Trang, 19 h le 11 décembre 2026 en heure du Vietnam et deux convives. Le contexte de recherche est en vietnamien. C et D emploient leurs propres règles de présélection et de validation, avec le même modèle et le même niveau de raisonnement. L’ordre C/D est alterné. Les dix générations sont indépendantes et aucun résultat du cache Helpeat n’a été réutilisé.

La présélection est mesurée localement sur le catalogue chargé. Le temps IA est mesuré par la passerelle autour de l’appel Responses. Le total additionne la présélection et le temps client aller-retour. Ces mesures excluent la capture initiale et la construction de la projection. Le témoin sans demande culinaire a envoyé un corps de requête strictement identique en C et D.

La réserve initiale de **0,404774 USD** inclut le plafond de sortie de chaque appel et une marge d’entrée. Avant chaque envoi, le coût comptabilisé et la réserve du prochain appel ont été comparés au plafond de **0,50 USD**. La somme la plus élevée à ce contrôle était de **0,154478 USD**. Aucun appel n’a été relancé. Les coûts ci-dessous reposent sur l’usage retourné et les tarifs Standard, y compris les écritures et lectures de cache d’entrée. Les tokens de raisonnement sont inclus dans la sortie. La facturation par appel n’est pas disponible dans les reçus. [Tarifs et compatibilité GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

## Mesures des dix appels

| Recherche | Version | Candidats | Restaurants | Présél. ms | IA s | Total s | Entrée | Sortie | Rais. | Entrée cachée | USD estimés |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hải sản tươi | C | 8 | 8 | 657,8 | 14,868 | 15,675 | 6 753 | 956 | 216 | 0 | 0,01322050 |
| Hải sản tươi | D | 5 | 5 | 198,2 | 12,723 | 13,261 | 5 571 | 910 | 347 | 0 | 0,01151300 |
| Tôm nướng | C | 1 | 1 | 443,2 | 4,282 | 4,844 | 2 439 | 217 | 84 | 0 | 0,00413300 |
| Tôm nướng | D | 9 | 7 | 202,9 | 20,799 | 21,191 | 9 250 | 1 170 | 516 | 0 | 0,01741175 |
| Pizza | C | 9 | 9 | 579,0 | 14,169 | 14,872 | 8 888 | 1 185 | 244 | 0 | 0,01703425 |
| Pizza | D | 6 | 6 | 201,8 | 12,459 | 12,800 | 5 978 | 979 | 424 | 0 | 0,01236675 |
| Nhà hàng chay | C | 5 | 5 | 471,6 | 9,765 | 10,476 | 4 452 | 720 | 275 | 0 | 0,00916425 |
| Nhà hàng chay | D | 1 | 1 | 123,0 | 3,733 | 4,034 | 1 205 | 206 | 111 | 0 | 0,00253550 |
| Nhà hàng yên tĩnh | C | 10 | 7 | 428,7 | 14,793 | 15,370 | 11 338 | 1 162 | 516 | 0 | 0,01998175 |
| Nhà hàng yên tĩnh | D | 10 | 7 | 428,8 | 16,477 | 17,039 | 11 338 | 1 265 | 635 | 11 335 | 0,00689475 |

| Agrégat | C | D | Ensemble |
| --- | ---: | ---: | ---: |
| Appels validés | 5/5 | 5/5 | 10/10 |
| Candidats cumulés | 33 | 31 | 64 |
| Restaurants proposés | 30 | 26 | 56 |
| Références de plats vérifiées dans le menu | 76 | 58 | 134 |
| Entrée | 33 870 | 33 342 | 67 212 |
| Sortie | 4 240 | 4 530 | 8 770 |
| Raisonnement | 1 335 | 2 033 | 3 368 |
| Présélection moyenne | 516,1 ms | 231,0 ms | 373,5 ms |
| IA moyenne | 11,575 s | 13,238 s | 12,407 s |
| Total moyen | 12,247 s | 13,665 s | 12,956 s |
| Coût estimé cumulé | 0,06353375 USD | 0,05072175 USD | 0,11425550 USD |

D réduit le temps local de présélection de 55,2 % dans ce rejeu. Le temps total moyen augmente de 11,6 %, surtout parce que la recherche de crevettes envoie neuf menus avec D et un seul avec C. L’écart de coût global dépend du cache d’entrée OpenAI sur la requête témoin identique. Sur les quatre recherches culinaires, les coûts estimés sont de 0,04355200 USD pour C et de 0,04382700 USD pour D. Avec un appel par variante et par cas, les temps indiquent ce qui s’est passé pendant la campagne.

## Pertinence et points à examiner

**Hải sản tươi.** D propose cinq spécialistes confirmés. C en propose cinq également, avec deux établissements dont la spécialisation fruits de mer est incertaine et Nem Nướng A Long en alternative. D conserve les réserves tirées des avis et indique que la fraîcheur au moment du repas reste inconnue. Dans trois justifications, le contrôle d’affichage D ramène un commentaire attribué à un avis sur la fraîcheur à une formule générique sur la spécialité. Le JSON distingue la justification de Terra du texte affiché.

**Tôm nướng.** C recommande Little Corner Restaurant. D élargit la présélection de 1 à 9 et recommande 7 restaurants, avec Green Home et Goen aux deux premières places. Little Corner reste candidat en D. I Restaurant et Nhà Xanh proposent du homard grillé. Ces deux entrées existent dans leurs menus et illustrent une marge de précision si la recherche cible les crevettes au sens strict. Chez Tiệm Phở Khói, deux libellés sont partiellement masqués dans le catalogue transmis et Terra signale cette limite.

**Pizza.** D retient les six restaurants qui documentent des pizzas et préserve les cinq premières places de C. C place Pinsa De Roma en sixième choix principal et ajoute deux alternatives de pâtes ou de gnocchis. Les plats existent sur les cartes respectives. D n’assimile pas la pinsa à la pizza. Il conserve notamment le Pepperoni de The Home Pizza grâce au libellé de menu d’origine.

**Nhà hàng chay.** Les deux versions placent Hủ Tiếu Khô Chay en tête. Les quatre autres restaurants de C documentent des options végétariennes et servent également des plats non végétariens. D réserve cette recherche aux établissements dont la spécialisation végétarienne est confirmée. La justification D pour Hủ Tiếu Khô Chay emploie une formulation ambiguë sur 19 h. Le créneau transmis était 15 h 30–21 h et permet d’affirmer que le restaurant est ouvert à 19 h selon l’horaire publié.

**Nhà hàng yên tĩnh.** Les dix candidats et la requête fournisseur sont identiques. Les cinq premières places coïncident. Les deux réponses retiennent aussi Mắm et signalent sa musique live, dont l’horaire est inconnu. C complète avec Pinsa De Roma et D avec OPTIMIST Casual Cafe. Cette différence vient de deux générations sur le même contexte. Les deux réponses attribuent les remarques sur le bruit aux avis disponibles.

Les 56 sélections utilisent des identifiants présents dans leurs candidats, sans doublons. Les 134 références de plats correspondent aux menus transmis. Le contrôle d’existence est distinct de la pertinence culinaire examinée ci-dessus. Les raisons, réserves, horaires et listes de candidats complets sont consultables dans le fichier détaillé. [Données JSON des dix appels](benchmark-reel-resultats.json)

## État de l’environnement

Seule la passerelle de benchmark isolée `helpeat-qual-20261127` a été réactivée pour transmettre les dix requêtes figées. Elle a été remise en état désactivé après les mesures, avec une réponse HTTP 410 vérifiée. Le contrôle des versions Edge montre que seul cet adaptateur de test a changé. Les comparaisons C/D ont été préparées et validées localement. La version D est en attente de validation.

## Restaurants et plats recommandés

### Hải sản tươi

**Version C**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Mai Hương Restaurant - Nha Trang | Principal | MỰC TƯƠI CHIÊN GIÒN · LẨU GHẸ · RAZOR CLAM |
| 2 | NHÀ HÀNG CẢM ĐỘNG | Principal | Mực chiên giòn · Ốc móng tay sốt bơ tỏi · Sò điệp nướng phô mai · Tôm sốt bơ tỏi |
| 3 | Nhà hàng hải sản JJ Seafood | Principal | Cá mú nướng mọi · Mực lá hấp hành · Ốc hương hấp sả · Tôm sú nướng muối ớt xanh |
| 4 | Quán Hải Sản Thanh Sương | Principal | Mực Lá Hấp Gừng · Lẩu Hải Sản · Gỏi Tôm |
| 5 | I Restaurant | Principal | Cua gạch sốt bơ tỏi · Nghêu hấp sả · Tôm hấp muối hạt |
| 6 | Bánh Canh Ghẹ Cô Ba Miền Biển - CN2 Thái Nguyên | Principal | Ủ NỤ GHẸ 1 · Ú Nu Vip (càng ghẹ, tôm tít, chả mực) · DĨA CHẢ MỰC |
| 7 | Luong Son Cang Restaurant | Principal | Cua xanh [person redacted] hấp gừng · Cua xanh [person redacted] ram me · Tôm thẻ nướng muối ớt |
| 8 | Nem Nướng A Long | Alternative | Chả cá thu chiên |

**Version D**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Mai Hương Restaurant - Nha Trang | Principal | Prawn · MỰC TƯƠI CHIÊN GIÒN · LẨU GHẸ |
| 2 | Nhà hàng hải sản JJ Seafood | Principal | Tôm sú nướng muối ớt xanh · Ốc hương hấp sả · Sò điệp nướng mỡ hành |
| 3 | Quán Hải Sản Thanh Sương | Principal | Lẩu Hải Sản · Mực Lá Hấp Gừng · Gỏi Tôm |
| 4 | I Restaurant | Principal | Baked oysters · Nghêu hấp sả · Tôm hùm nướng bơ tỏi |
| 5 | Luong Son Cang Restaurant | Principal | Tôm thẻ sốt bơ tỏi · Cháo Hải Sản · Cua xanh [person redacted] hấp gừng |

### Nhà hàng chay

**Version C**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Hủ Tiếu Khô Chay | Principal | Hủ tiếu khô chay |
| 2 | Kerala Palace Authentic Indian Restaurant | Principal | Mix Veg Curry · Veg Chettinadu · Veg Korma · Veg Samoosa |
| 3 | Mắm Restaurant - Hidden Vietnamese Flavors | Principal | Mì xào chay rau nấm |
| 4 | Bottega 26 | Principal | VEGETARIAN CANNELLONI |
| 5 | Bánh mì Út Thương | Principal | Tofu Vegetarian · Fried Egg Cheese Vegetarian |

**Version D**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Hủ Tiếu Khô Chay | Principal | Hamburger chay · Hủ tiếu khô chay |

### Nhà hàng yên tĩnh

**Version C**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Kerala Palace Authentic Indian Restaurant | Principal | Tandoori Chicken · Veg Samoosa |
| 2 | MaXi's | Principal | Ribeye Steak · Spaghetti Bolognese |
| 3 | Tiệm Phở Khói - Steamy Pho Restaurant | Principal | PHỞ BÒ TÁI · PHỞ ĐẶC BIỆT |
| 4 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang | Principal | Braised Beef Short Ribs · Swedish Salmon Gratin |
| 5 | Norden Steakhouse | Principal | Picanha · MS2+ / portion · Grilled Octopus |
| 6 | Mắm Restaurant - Hidden Vietnamese Flavors | Principal | Cơm chiên muối é gà lá chanh · Gỏi củ hũ dừa tôm mực |
| 7 | Pinsa De Roma | Principal | PINSA NAPOLI · Linguine frutti di mare |

**Version D**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Kerala Palace Authentic Indian Restaurant | Principal | Butter Chicken · Tandoori Chicken |
| 2 | MaXi's | Principal | Lasagne Classic · Ribeye Steak |
| 3 | Tiệm Phở Khói - Steamy Pho Restaurant | Principal | PHỞ BÒ NAM · PHỞ BÒ TÁI |
| 4 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang | Principal | Braised Beef Short Ribs · Swedish Salmon Gratin |
| 5 | Norden Steakhouse | Principal | Picanha · MS2+ / portion · Wagyu Bruschetta |
| 6 | OPTIMIST Casual Cafe | Principal | Duck Sandwich with Mulberry Jam & Cream Cheese · Tuna Confit, Pickles & Tonnato Sauce Sandwich MUST |
| 7 | Mắm Restaurant - Hidden Vietnamese Flavors | Principal | Bánh hỏi thịt nướng chả giò · Cơm chiên muối é gà lá chanh |

### Pizza

**Version C**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | The Home Pizza Nha Trang | Principal | Margherita · Pizza Cá Hồi · Pizza Hải Sản Phú Quốc · Pizza Phô Mai |
| 2 | MaXi's | Principal | Pizza Burrata · Pizza Napoli · Pizza Pepperoni · Pizza Quattro Formaggi |
| 3 | Bottega 26 | Principal | MARGHERITA |
| 4 | K.HOUSE Restaurant | Principal | Pizza Bò Bulgogi/Bulgogi Pizza · Pizza Hải sản/Seafood Pizza · Pizza Margherita/Маргарита Пицца · Pizza Xúc Xích Pepperoni/Pepperoni Pizza |
| 5 | Bếp Nhà Thu | Principal | Pizza miếng bò phô mai · Pizza miếng phô mai · Pizza miếng sốt phô mai |
| 6 | Pinsa De Roma | Principal | PINSA MARGHERITA |
| 7 | Johnny Steak House 1 | Principal | 4 Cheeses Pizza with Honey · Groud Beef and Cheese Chicago style Pizza · Johnny Meat-lover and Milano Salami Pizza · Margherita Pizza · Signature Nha Trang Seafood Pizza |
| 8 | TITO restaurant | Alternative | Crab Meat Pasta · Crab Rosé Pasta · Rich Tomato Seafood Pasta · Seafood Pasta · Seafood Spaghetti |
| 9 | Barrique Nha Trang | Alternative | Homemade Gnocchi |

**Version D**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | The Home Pizza Nha Trang | Principal | Margherita · Pepperoni · Pizza Hải Sản Phú Quốc |
| 2 | MaXi's | Principal | Pizza Burrata · Pizza Pepperoni · Pizza Quattro Formaggi |
| 3 | Bottega 26 | Principal | FOUR CHEESE · MARGHERITA · ROMANA |
| 4 | K.HOUSE Restaurant | Principal | Pizza Bò Bulgogi/Bulgogi Pizza · Pizza Margherita/Маргарита Пицца · Pizza Xúc Xích Pepperoni/Pepperoni Pizza |
| 5 | Bếp Nhà Thu | Principal | Pizza miếng bò phô mai · Pizza miếng phô mai · Pizza miếng sốt phô mai |
| 6 | Johnny Steak House 1 | Principal | 4 Cheeses Pizza with Honey · Groud Beef and Cheese Chicago style Pizza · Margherita Pizza |

### Tôm nướng

**Version C**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Little Corner Restaurant | Principal | Tôm nướng muối ớt |

**Version D**

| Rang | Restaurant | Groupe | Plats affichés |
| ---: | --- | --- | --- |
| 1 | Nhà hàng Green Home | Principal | GRILLED PRAWNS |
| 2 | Goen Restaurant | Principal | Grilled Prawns with Rich Bisque Sauc |
| 3 | Nhà hàng hải sản JJ Seafood | Principal | Tôm sú nướng muối ớt xanh |
| 4 | Tiệm Phở Khói - Steamy Pho Restaurant | Principal | TÔM [person redacted] TỎI · TÔM [person redacted] MAI |
| 5 | Johnny Steak House 1 | Principal | Tôm Xiên Nướng Sốt Cay Kiểu Ý |
| 6 | I Restaurant | Principal | Tôm đất nướng xiên · Tôm hùm nướng bơ tỏi |
| 7 | Nhà Xanh | Principal | Tôm Hùm Nướng 2 Vị |
