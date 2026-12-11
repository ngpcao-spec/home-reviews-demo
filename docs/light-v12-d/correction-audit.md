# Helpeat · Audit de la correction Light V12 D

Les 62 tests existants et 11 nouveaux tests passent. Sur l’instantané V14 de Nha Trang, Green Home et Goen peuvent être présélectionnés pour « Tôm nướng ». Pour « Hải sản tươi » et « Nhà hàng hải sản », D demande une spécialisation fruits de mer confirmée. Les cinq recherches sans critère culinaire produisent la même requête fournisseur, les mêmes candidats dans le même ordre et la même réponse simulée que C.

Les vérifications ont porté sur la branche locale `test-light-v12-d`, avec GPT-6.1 Terra Medium configuré et un transport fournisseur simulé. Aucun appel OpenAI et aucune opération en production ou dans Daily. Le cache de test D porte la version `menu-v14-d-2`.

## Distinction des intentions

| Recherche | Règle appliquée | Résultat sur l’instantané |
| --- | --- | --- |
| Hải sản tươi / Nhà hàng hải sản | Spécialisation confirmée, sous réserve de la zone et de l’horaire | Mai Hương, JJ Seafood, Lương Sơn Cảng, I Restaurant et Hải Sản Thanh Sương à 19h00. La spécialité fruits de mer de NHÀ HÀNG CẢM ĐỘNG reste incertaine. |
| Tôm nướng | Préparation de crevettes grillées documentée par le menu actif | 9 candidats. Green Home propose `GRILLED PRAWNS`. Goen propose `Grilled Prawns with Rich Bisque Sauc`. |
| Bò bít tết | Pièce ou préparation de steak de bœuf documentée dans le menu | 11 candidats. La carte de Green Home indique par exemple `PAN-SEARED HOKUBE STRIPLOIN STEAK`. |
| Nhà hàng có hải sản, yên tĩnh, có máy lạnh | Offre de plats de fruits de mer et critères pratiques demandés | 12 candidats dont Green Home et MaXi’s. Le calme reste à vérifier chez Green Home. |

Le pluriel anglais `prawns` et les formulations vietnamiennes non accentuées suffisamment précises sont reconnus sur le menu. Une preuve reste liée au plat et au menu actif de l’établissement. Une spécialité confirmée qualifie l’établissement. La fraîcheur du jour reste inconnue.

## Rejeu des dix scénarios C/D

| Scénario | C | D avant | D corrigé | Établissements présélectionnés par D |
| --- | ---: | ---: | ---: | --- |
| Hải sản | 8 | 5 | 5 | Mai Hương, JJ Seafood, Lương Sơn Cảng, I Restaurant, Hải Sản Thanh Sương |
| Pizza | 9 | 6 | 6 | Bếp Nhà Thu, The Home Pizza Nha Trang, MaXi’s, K.HOUSE, Bottega 26, Johnny Steak House 1 |
| Steak | 15 | 12 | 12 | Barrique, Hủ Tiếu Châu Linh, Green Home, Tiệm Phở Khói, MaXi’s, Norden Steakhouse, TITO, K.HOUSE, Johnny Steak House 1, Phuc An Hill, Smoky Pit, Phở Lý Quốc Sư |
| Món Nhật | 8 | 5 | 5 | Green Home, Goen, Mai Hương, TITO, Little Corner |
| Món chay | 5 | 6 | 6 | Kerala Palace, Hủ Tiếu Khô Chay, Nhà hàng Nha Trang xưa, Mắm, Bánh mì Út Thương, Bottega 26 |
| Sans catégorie précise | 11 | 11 | 11 | Barrique, Hủ Tiếu Châu Linh, Bún Riêu Cô Hai, Kerala Palace, Goen, MaXi’s, NHÀ HÀNG CẢM ĐỘNG, Stockholm Bistro, Bếp Nhà Thu, Norden, Mai Hương |
| Multicritère | 11 | 5 | 5 | I Restaurant, Mai Hương, JJ Seafood, Lương Sơn Cảng, Hải Sản Thanh Sương |
| Recherche 42 à 07h00 | 20 | 1 | 1 | Lương Sơn Cảng, horaires inconnus |
| Recherche 42 à 12h00 | 8 | 5 | 5 | Mai Hương, JJ Seafood, Lương Sơn Cảng, I Restaurant, Hải Sản Thanh Sương |
| Recherche 42 à 19h00 | 8 | 5 | 5 | Mai Hương, JJ Seafood, Lương Sơn Cảng, I Restaurant, Hải Sản Thanh Sương |
| **Total** | **103** | **61** | **61** | |

Les 129 plats archivés ont été rapprochés par identifiant d’établissement et référence de menu. Les sept empreintes des requêtes de la campagne C correspondent aux archives. D conserve 99 sélections et en écarte 30 parce que leur établissement ne figure pas dans la présélection. La demande multicritère archivée commence par « Hải sản tươi », qui active la règle spécialiste validée. La formulation explicite de disponibilité au menu réintègre Green Home et MaXi’s.

Les noms complets, les plats et les motifs de sortie figurent dans le JSON. Les horaires inconnus et les spécialités incertaines y restent identifiables. [Données complètes de l’audit](correction-comparaison.json)

Le rejeu de la recherche 42 repose sur la zone de Nha Trang aux trois horaires indiqués. Il utilise l’instantané commun et les horaires de l’établissement qui y figurent.

## Négations

Les exclusions sont traitées avant la recherche positive. Les deux demandes mixtes gardent chacune leurs deux critères. Un plat explicitement contraire à une exclusion est retiré des suggestions. Un établissement peut rester candidat lorsque des plats pertinents existent mais que leur composition est inconnue. Aucun de ces plats incertains ne peut être rendu comme une suggestion validée. Lorsqu’une exclusion est reconnue, le serveur affiche une explication issue de l’état du menu et une demande de confirmation auprès de l’établissement.

| Demande | Restaurants C → D | Plats documentés parmi les restaurants D | Plats contradictoires écartés | Plats incertains |
| --- | ---: | ---: | ---: | ---: |
| Không hải sản, yên tĩnh | 10 → 9 | 37 | 49 | 317 |
| Restaurant calme sans fruits de mer | 10 → 9 | 37 | 49 | 317 |
| Không ăn thịt bò | 11 → 7 | 69 | 14 | 224 |
| Pizza sans viande | 11 → 6 | 0 | 9 | 25 |
| Hải sản nhưng không ăn tôm | 11 → 5 | 0 | 28 | 92 |
| Không muốn ăn pizza | 11 → 7 | 15 | 0 | 64 |

Le décompte des plats porte sur les fiches D présélectionnées. Les plats des fiches écartées figurent dans les motifs de sortie du JSON. I Restaurant est écarté des deux recherches sans fruits de mer en raison de sa spécialisation confirmée et de l’absence de plat compatible documenté. Dans les six pizzerias de « Pizza sans viande », les suggestions restent vides faute de preuve sur la composition. Pour « Không muốn ăn pizza », les alternatives documentées incluent le `Bún riêu cua` de Bún Riêu Cô Hai et le `Nem nướng` de Nem Nướng Hồng Vũ.

Les cinq contrôles sans critère culinaire donnent respectivement 11, 12, 9, 7 et 16 candidats pour la découverte libre, le calme avec climatisation, la salle privée pour quatre personnes, le calme avec terrasse et la terrasse ouverte avec bonne ambiance. Les cinq comparaisons de bout en bout sont identiques à C.

## Vérification et validation

- L’analyse Deno des deux points d’entrée Edge et les vérifications de lint passent.
- Le rapport du rejeu historique de C conserve la même empreinte SHA-256 après la correction.
- Les 10 requêtes du futur benchmark C/D sur cinq cas sont préparées localement. Leur exécution reste soumise à validation.
- Le filtre structuré s’appuie sur les formulations et exclusions reconnues. Un menu incomplet peut laisser la composition d’un plat incertaine.

Le fichier JSON contient les résultats détaillés des dix comparaisons sous `scenarios`, les 129 sélections sous `historical_dishes` dans chaque scénario, les six exclusions sous `negations` et les cinq témoins sous `no_culinary_controls`. Le fichier publie des noms d’établissements, des libellés de menus et des constats d’audit. [Données complètes de l’audit](correction-comparaison.json)
