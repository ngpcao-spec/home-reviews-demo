# Light V12 V14 — Simulation de la présélection adaptative

Les sept recherches ont été rejouées sur le même instantané de Nha Trang que le [premier rapport](rapport.md). L’empreinte SHA-256 a été contrôlée. Pour A, les listes, les groupes, les nombres de plats et les tokens reproduisent les résultats archivés. Les deux configurations utilisent le format compact et produisent la même requête Terra Medium, à l’exception des candidats et des données liées à leur sélection.

- **A** transmet les 20 premiers candidats de l’algorithme actuel.
- **B** garde les candidats nécessaires au nombre de résultats prévu, puis ajoute des choix principaux de même niveau de preuve culinaire, avec des souhaits au moins aussi bien couverts. Les alternatives occupent les places prévues par la répartition dynamique. Une recherche sans catégorie ni souhait explicite utilise les dix places prévues.
- Les notes, les rapports et les menus normalisés restent complets pour les candidats retenus. La vérification compare chaque plat, dans le même ordre, avant et après l’encodage compact.

## Résultats

| Recherche | Candidats A → B | Tokens estimés A → B | Réduction | Plats de tous les menus A → B | Principaux + alternatives B |
|---|---:|---:|---:|---:|---:|
| Hải sản | 20 → 12 | 14 806 → 7 423 | 49,86 % | 559 → 261 | 7 + 3 |
| Pizza | 20 → 10 | 14 618 → 8 397 | 42,56 % | 550 → 278 | 7 + 3 |
| Steak | 20 → 15 | 17 020 → 14 064 | 17,37 % | 714 → 482 | 7 + 3 |
| Món Nhật | 20 → 10 | 13 378 → 7 535 | 43,68 % | 509 → 309 | 2 + 8 |
| Món chay | 20 → 10 | 20 403 → 9 833 | 51,81 % | 870 → 371 | 4 + 6 |
| Sans catégorie précise | 20 → 10 | 12 537 → 7 904 | 36,95 % | 473 → 303 | 7 + 3 |
| Multicritère | 20 → 12 | 15 935 → 7 533 | 52,73 % | 595 → 243 | 7 + 3 |

Au total, **140 → 79 candidats** et **108 697 → 62 689 tokens estimés**, soit **−42,33 %**. Les tokens du prompt, du schéma et des données sont mesurés localement avec o200k_base. Le formatage ajouté par OpenAI et les tokens de sortie ne sont pas compris.

Deux contrôles isolent les changements. La vérification culinaire seule, avec le plafond actuel, donne 106 018 tokens. La taille adaptative seule, avec les correspondances d’origine, donne 66 245 tokens. Les deux effets ne s’additionnent pas directement, car les candidats et leurs rapports changent.

## Faux positifs culinaires

Pour la demande générique **Steak**, la preuve recherchée est un steak servi comme plat. Un phở, un sandwich, une galette de burger, un intitulé de rubrique ou un steak de poisson ne documente pas à lui seul cette correspondance. Le catalogue conserve ces libellés dans les menus. Les correspondances directes passent de 15 à 12. MaXi’s, Norden Steakhouse et Smoky Pit restent parmi les établissements classés par catégorie.

Pour **Món chay**, la vérification garde les tons vietnamiens. La forme chay indique un plat végétarien, tandis que cháy et chảy décrivent ici une cuisson ou une texture. Les termes végétariens explicites en français et en anglais restent pris en compte. Les correspondances directes passent de huit à quatre. Le rayon atteint 20 km lors de la recherche de correspondances. Pour les six alternatives, la présence de plats végétariens reste à vérifier sur le menu.

| Recherche | Établissement mal classé en A | Libellé à l’origine du rapprochement |
|---|---|---|
| Steak | Goen Restaurant | Hamburger Steak |
| Steak | Bánh mì Út Thương | B.8 Steak & Cheese Mozzarella |
| Steak | Phở Thìn | Phở Steak + Đuôi |
| Món chay | Nhà hàng Nha Trang xưa | BA CHỈ RANG CHÁY CẠNH |
| Món chay | Luong Son Cang Restaurant | Cua xanh [person redacted] cháy tỏi |
| Món chay | Johnny Steak House 1 | Ham-Bơ-Gơ Bít Tết Mỹ Cỡ Lớn Phô Mai Chảy |
| Món chay | Phuc An Hill - Restaurant | Cơm Cháy Mỡ Hành/Cơm Xanh |

## Restaurants écartés du lot transmis

La colonne « écartés » compare A et B. Les ajouts éventuels et le motif de chaque retrait figurent dans le JSON, avec les listes finales de candidats et les deux contrôles.

| Recherche | Écartés | Ajoutés |
|---|---|---|
| Hải sản | Barrique Nha Trang · Bún Riêu Cô [person redacted] · Shabu Ssam BBQ Restaurant · Kerala Palace Authentic Indian Restaurant · Nhà hàng Green Home · Goen Restaurant · The Home Pizza Nha Trang · Tiệm Phở Khói - Steamy Pho Restaurant | Aucun |
| Pizza | Cơm Gà Xối Mắm B-Food · Shabu Ssam BBQ Restaurant · Kerala Palace Authentic Indian Restaurant · Bánh cuốn Quỳnh Hoa · Nhà hàng Green Home · Goen Restaurant · Tiệm Phở Khói - Steamy Pho Restaurant · NHÀ HÀNG CẢM [person redacted] · Hủ Tiếu Khô Chay · Le Petit Chef - Nha Trang | Aucun |
| Steak | Goen Restaurant · Bánh mì Út Thương · Phở Thìn · Kerala Palace Authentic Indian Restaurant · Bếp Nhà Thu | Aucun |
| Món Nhật | Bánh cuốn Quỳnh Hoa · Nhà hàng Green Home · The Home Pizza Nha Trang · Tiệm Phở Khói - Steamy Pho Restaurant · MaXi's · NHÀ HÀNG CẢM [person redacted] · Hủ Tiếu Khô Chay · Le Petit Chef - Nha Trang · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · Cilantro Restaurant 2 | Aucun |
| Món chay | Nhà hàng Nha Trang xưa · Luong Son Cang Restaurant · Johnny Steak House 1 · Phuc An Hill - Restaurant · Little Corner Restaurant · Phở Thìn · Smoky Pit_Meat Restaurant Texas BBQ · Barrique Nha Trang · HỦ TIẾU CHÂU LINH · Bún Riêu Cô [person redacted] | Aucun |
| Sans catégorie précise | Nhà hàng Green Home · The Home Pizza Nha Trang · MaXi's · NHÀ HÀNG CẢM [person redacted] · Hủ Tiếu Khô Chay · Le Petit Chef - Nha Trang · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · Cilantro Restaurant 2 · Phở Hát Giang · Bánh xèo Cô [person redacted] | Aucun |
| Multicritère | MaXi's · Kerala Palace Authentic Indian Restaurant · Nhà hàng Green Home · Tiệm Phở Khói - Steamy Pho Restaurant · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · OPTIMIST Casual Cafe · Norden Steakhouse · Mắm Restaurant - Hidden Vietnamese Flavors | Aucun |

## Validation

Les 29 tests ciblés couvrent le classement par preuve, les menus complets, les dix places proposées, le plafond de vingt candidats et les faux positifs ci-dessus. Les sept simulations ont utilisé zéro appel IA. Le classement final par Terra Medium et l’effet du choix plus réduit sur la qualité restent à vérifier lors des tests réels. La simulation s’exécute localement sur l’instantané archivé, avec la stratégie adaptative disponible pour le banc d’essai.

```sh
node scripts/audit-light-v12-v14-adaptive.ts <instantane-json-prive> > adaptatif.json
```

[Données détaillées](adaptatif.json)
