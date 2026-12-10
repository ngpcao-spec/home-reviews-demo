# Helpeat « Đi ăn cùng nhau » — Light V12 et catalogue V14

La présélection classe les restaurants selon la meilleure preuve de correspondance culinaire disponible, dans l’ordre catégorie, spécialité, puis plat documenté au menu. Les souhaits, la note HOME Reviews, l’adaptation au groupe et la distance départagent les restaurants au même niveau. Le filtre géographique et le contrôle des horaires restent ceux de Light V12. La recherche garde au plus vingt candidats pour dix recommandations, avec sept choix principaux et trois alternatives lorsque les correspondances le permettent.

Le banc d’essai utilise un instantané unique lu dans Supabase en lecture seule le 10 décembre 2026 à 16 h 22, heure de Nha Trang. Il contient **103 établissements**, dont **87 avec des libellés normalisés**, et 2 159 entrées de référentiel. Les sept recherches partent du même point de test public à Nha Trang et visent le dîner à 19 h. Le scénario multicritère porte sur six personnes, les autres sur deux.

La référence est l’Edge Function **restaurant-light-v12, version 8**, telle que téléchargée depuis Supabase. La colonne « Compact seul » applique le format compact testé aux candidats et menus de la référence, sans changer les critères ni le prompt. La dernière colonne combine la nouvelle présélection, le nettoyage des menus et le schéma de sortie enrichi. Les tokens sont estimés localement avec o200k_base, à partir du prompt, du JSON d’entrée et du schéma. L’enrobage du fournisseur et les tokens de sortie sont exclus de ces mesures.

## Résultats

| Recherche | Catégorie | Spécialité | Menu | Principaux + alternatives | Entrées menu actuelles → V14 | V12 actuel | Compact seul | V14 compact | Gain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hải sản | 6 | 9 | 45 | 7 + 3 | 633 → 559 | 23 121 | 17 659 | 14 806 | 35,96 % |
| Pizza | 2 | 2 | 7 | 7 + 3 | 535 → 550 | 18 609 | 14 078 | 14 618 | 21,45 % |
| Steak | 3 | 3 | 15 | 7 + 3 | 555 → 714 | 19 221 | 14 712 | 17 020 | 11,45 % |
| Món Nhật | 1 | 0 | 2 | 2 + 8 | 473 → 509 | 16 960 | 12 444 | 13 378 | 21,12 % |
| Món chay | 0 | 1 | 8 | 7 + 3 | 757 → 870 | 25 090 | 19 069 | 20 403 | 18,68 % |
| Sans catégorie précise | 0 | 0 | 0 | 7 + 3 | 473 → 473 | 16 956 | 12 440 | 12 537 | 26,06 % |
| Multicritère | 6 | 9 | 45 | 7 + 3 | 747 → 595 | 24 809 | 18 934 | 15 935 | 35,77 % |

Total sur sept recherches **144 766 → 108 697 tokens estimés**, soit **−24,92 %**. Le format compact seul atteint 109 336 tokens. Les nombres d’entrées de menu varient aussi parce que la sélection des restaurants change.

Les colonnes de preuves peuvent se recouper. Un établissement trouvé par catégorie et par menu compte dans les deux colonnes. La colonne « Preuve » des listes finales retient le meilleur niveau. Les correspondances ont été comptées après le filtre géographique et les horaires au rayon retenu.

### Nettoyage à candidats identiques

| Recherche | Entrées de menu avant → après | Tokens avant → après | Gain lié aux menus |
|---|---:|---:|---:|
| Hải sản | 559 → 559 | 14 813 → 14 806 | 7 |
| Pizza | 552 → 550 | 14 762 → 14 618 | 144 |
| Steak | 717 → 714 | 17 200 → 17 020 | 180 |
| Món Nhật | 509 → 509 | 13 385 → 13 378 | 7 |
| Món chay | 873 → 870 | 20 563 → 20 403 | 160 |
| Sans catégorie précise | 473 → 473 | 12 544 → 12 537 | 7 |
| Multicritère | 595 → 595 | 15 943 → 15 935 | 8 |

À candidats identiques, les libellés raccourcis et les entrées redondantes retirées économisent **513 tokens**. Le JSON détaille par restaurant les libellés modifiés et le motif. Les menus V14 sont déjà largement nettoyés en amont.

## Données préservées et limites

- Le moteur prend une seule langue du catalogue. Il retire les numéros de menu identifiables, les grammages de présentation, les tailles et quantités commerciales, les doublons et les traductions explicitement signalées. Une mention ambiguë avec une barre oblique est conservée, car elle peut distinguer deux préparations. Les sauces qui différencient deux variantes restent dans leurs libellés.
- Les rapports transmis contiennent les observations positives et négatives du moteur courant, leurs effectifs, leur contexte et leur date. Le banc d’essai a vérifié leur restitution dans le compact. Les notes et nombres d’avis HOME Reviews restent complets. Les changements de présélection expliquent les écarts du nombre de rapports entre colonnes.
- Le format compact garde le statut d’ouverture à l’heure recherchée et l’intervalle correspondant. Les horaires hebdomadaires restent disponibles pour l’affichage, tandis que les horaires inconnus restent signalés comme tels.
- L’IA pourra fournir des références de plats propres à chaque restaurant. Le serveur vérifie leur appartenance au menu transmis puis restitue le libellé publié. Les associations, les prix et les disponibilités réelles découlent du catalogue existant. Aucun plafond de plats par menu n’a été ajouté.
- Les seize établissements sans libellés V14 exploitables utilisent leurs plats actifs existants quand ils en ont. Une classification culinaire peu renseignée reporte la correspondance vers la spécialité ou le menu. Dans le scénario Món Nhật, le rayon s’élargit à 20 km et les deux correspondances directes sont complétées par huit alternatives.
- Le scénario multicritère place I Restaurant en tête de la présélection. Le calme et le contexte familial y sont documentés. La climatisation reste à vérifier.

## Listes par recherche

Les deux colonnes de candidats présentent le rang de transmission au moteur. P et A indiquent le groupe proposé à Terra, respectivement principal et alternative. Ces listes proviennent de la présélection hors ligne.

### Hải sản

- **Catégorie** — NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood · Luong Son Cang Restaurant · Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên · I Restaurant
- **Spécialité** — NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood · Luong Son Cang Restaurant · Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên · I Restaurant · Bánh Canh [person redacted] - Mai Xuân Thưởng · Bánh Canh [person redacted] T&N · Bánh Canh [person redacted] Ân
- **Menu** — NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood · Luong Son Cang Restaurant · Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên · I Restaurant · Bánh Canh [person redacted] - Mai Xuân Thưởng · Bánh Canh [person redacted] T&N · Bánh Canh [person redacted] Ân · Barrique Nha Trang · Bún Riêu Cô [person redacted] · Shabu Ssam BBQ Restaurant · Kerala Palace Authentic Indian Restaurant · Nhà hàng Green Home · Goen Restaurant · The Home Pizza Nha Trang · Tiệm Phở Khói - Steamy Pho Restaurant · MaXi's · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · OPTIMIST Casual Cafe · Norden Steakhouse · Bánh Mì Hội An 1996 \| Traditional Banh [person redacted] · Nhà hàng Nha Trang xưa · Mắm Restaurant - Hidden Vietnamese Flavors · TITO restaurant · Pinsa De Roma · K.HOUSE Restaurant · Tiệm Mì Gia Thành Ký · Bún Chả Cô [person redacted] · Bánh xèo cô [person redacted] · Quán Bánh Canh - Bún Cá Hai Cá · Little Corner Restaurant · Bottega 26 · Cháo lòng Bà [person redacted] · BUN CHA OBAMA . BUN OC HA NOI · Hủ tiếu Nam Vang Sa Đéc · Phở Thìn · Johnny Steak House 1 · Phuc An Hill - Restaurant · Bún chả phố cổ Hà Nội · Smoky Pit_Meat Restaurant Texas BBQ · A Phát Restaurant · Cơm Sườn Chú - Grilled Pork Rice · Bún Cá Nguyên Loan · Bánh căn Thủy 34 B6 VCN Phước Hải

Rayon V14 de 5 km. 12 candidats communs et 16 → 13 rapports.

| Rang | Candidat actuel | Candidat V14 | Preuve V14 |
|---:|---|---|---|
| 1 | Shabu Ssam BBQ Restaurant (P) | NHÀ HÀNG CẢM [person redacted] (P) | Catégorie |
| 2 | The Home Pizza Nha Trang (P) | Mai Hương Restaurant - Nha Trang (P) | Catégorie |
| 3 | Tiệm Phở Khói - Steamy Pho Restaurant (P) | Nhà hàng hải sản JJ Seafood (P) | Catégorie |
| 4 | NHÀ HÀNG CẢM [person redacted] (P) | Luong Son Cang Restaurant (P) | Catégorie |
| 5 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (P) | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (P) | Catégorie |
| 6 | Mai Hương Restaurant - Nha Trang (P) | I Restaurant (P) | Catégorie |
| 7 | Nhà hàng Nha Trang xưa (P) | Bánh Canh [person redacted] - Mai Xuân Thưởng (P) | Spécialité |
| 8 | Barrique Nha Trang (A) | HỦ TIẾU CHÂU LINH (A) | — |
| 9 | HỦ TIẾU CHÂU LINH (A) | Cơm Gà Xối Mắm B-Food (A) | — |
| 10 | Bún Riêu Cô [person redacted] (A) | Bếp Nhà Thu (A) | — |
| 11 | Mắm Restaurant - Hidden Vietnamese Flavors (P) | Bánh Canh [person redacted] T&N (P) | Spécialité |
| 12 | TITO restaurant (P) | Bánh Canh [person redacted] Ân (P) | Spécialité |
| 13 | Nhà hàng hải sản JJ Seafood (P) | Barrique Nha Trang (P) | Menu |
| 14 | K.HOUSE Restaurant (P) | Bún Riêu Cô [person redacted] (P) | Menu |
| 15 | Luong Son Cang Restaurant (P) | Shabu Ssam BBQ Restaurant (P) | Menu |
| 16 | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (P) | Kerala Palace Authentic Indian Restaurant (P) | Menu |
| 17 | Little Corner Restaurant (P) | Nhà hàng Green Home (P) | Menu |
| 18 | I Restaurant (P) | Goen Restaurant (P) | Menu |
| 19 | Hủ tiếu Nam Vang Sa Đéc (P) | The Home Pizza Nha Trang (P) | Menu |
| 20 | Bún chả phố cổ Hà Nội (P) | Tiệm Phở Khói - Steamy Pho Restaurant (P) | Menu |

### Pizza

- **Catégorie** — MaXi's · Bottega 26
- **Spécialité** — MaXi's · Bottega 26
- **Menu** — MaXi's · Bottega 26 · Bếp Nhà Thu · The Home Pizza Nha Trang · Pinsa De Roma · K.HOUSE Restaurant · Johnny Steak House 1

Rayon V14 de 5 km. 19 candidats communs et 12 → 13 rapports.

| Rang | Candidat actuel | Candidat V14 | Preuve V14 |
|---:|---|---|---|
| 1 | Bếp Nhà Thu (P) | MaXi's (P) | Catégorie |
| 2 | The Home Pizza Nha Trang (P) | Bottega 26 (P) | Catégorie |
| 3 | MaXi's (P) | Bếp Nhà Thu (P) | Menu |
| 4 | K.HOUSE Restaurant (P) | The Home Pizza Nha Trang (P) | Menu |
| 5 | Bottega 26 (P) | Pinsa De Roma (P) | Menu |
| 6 | Johnny Steak House 1 (P) | K.HOUSE Restaurant (P) | Menu |
| 7 | Barrique Nha Trang (A) | Johnny Steak House 1 (P) | Menu |
| 8 | HỦ TIẾU CHÂU LINH (A) | Barrique Nha Trang (A) | — |
| 9 | Bún Riêu Cô [person redacted] (A) | HỦ TIẾU CHÂU LINH (A) | — |
| 10 | Mì Hoành Thánh Phúc Ký (A) | Bún Riêu Cô [person redacted] (A) | — |
| 11 | Cơm Gà Xối Mắm B-Food (A) | Cơm Gà Xối Mắm B-Food (A) | — |
| 12 | Shabu Ssam BBQ Restaurant (A) | Shabu Ssam BBQ Restaurant (A) | — |
| 13 | Kerala Palace Authentic Indian Restaurant (A) | Kerala Palace Authentic Indian Restaurant (A) | — |
| 14 | Bánh cuốn Quỳnh Hoa (A) | Bánh cuốn Quỳnh Hoa (A) | — |
| 15 | Nhà hàng Green Home (A) | Nhà hàng Green Home (A) | — |
| 16 | Goen Restaurant (A) | Goen Restaurant (A) | — |
| 17 | Tiệm Phở Khói - Steamy Pho Restaurant (A) | Tiệm Phở Khói - Steamy Pho Restaurant (A) | — |
| 18 | NHÀ HÀNG CẢM [person redacted] (A) | NHÀ HÀNG CẢM [person redacted] (A) | — |
| 19 | Hủ Tiếu Khô Chay (A) | Hủ Tiếu Khô Chay (A) | — |
| 20 | Le Petit Chef - Nha Trang (A) | Le Petit Chef - Nha Trang (A) | — |

### Steak

- **Catégorie** — MaXi's · Norden Steakhouse · Smoky Pit_Meat Restaurant Texas BBQ
- **Spécialité** — MaXi's · Norden Steakhouse · Smoky Pit_Meat Restaurant Texas BBQ
- **Menu** — MaXi's · Norden Steakhouse · Smoky Pit_Meat Restaurant Texas BBQ · Barrique Nha Trang · HỦ TIẾU CHÂU LINH · Nhà hàng Green Home · Goen Restaurant · Tiệm Phở Khói - Steamy Pho Restaurant · TITO restaurant · Bánh mì Út Thương · K.HOUSE Restaurant · Phở Thìn · Johnny Steak House 1 · Phuc An Hill - Restaurant · Phở Lý Quốc Sư - Mai Xuân Thưởng

Rayon V14 de 5 km. 14 candidats communs et 12 → 13 rapports.

| Rang | Candidat actuel | Candidat V14 | Preuve V14 |
|---:|---|---|---|
| 1 | MaXi's (P) | MaXi's (P) | Catégorie |
| 2 | Norden Steakhouse (P) | Norden Steakhouse (P) | Catégorie |
| 3 | Smoky Pit_Meat Restaurant Texas BBQ (P) | Smoky Pit_Meat Restaurant Texas BBQ (P) | Catégorie |
| 4 | Johnny Steak House 1 (P) | Barrique Nha Trang (P) | Menu |
| 5 | Barrique Nha Trang (A) | HỦ TIẾU CHÂU LINH (P) | Menu |
| 6 | HỦ TIẾU CHÂU LINH (A) | Nhà hàng Green Home (P) | Menu |
| 7 | Bún Riêu Cô [person redacted] (A) | Goen Restaurant (P) | Menu |
| 8 | Mì Hoành Thánh Phúc Ký (A) | Bún Riêu Cô [person redacted] (A) | — |
| 9 | Cơm Gà Xối Mắm B-Food (A) | Cơm Gà Xối Mắm B-Food (A) | — |
| 10 | Shabu Ssam BBQ Restaurant (A) | Shabu Ssam BBQ Restaurant (A) | — |
| 11 | Kerala Palace Authentic Indian Restaurant (A) | Tiệm Phở Khói - Steamy Pho Restaurant (P) | Menu |
| 12 | Bếp Nhà Thu (A) | TITO restaurant (P) | Menu |
| 13 | Bánh cuốn Quỳnh Hoa (A) | Bánh mì Út Thương (P) | Menu |
| 14 | Nhà hàng Green Home (A) | K.HOUSE Restaurant (P) | Menu |
| 15 | Goen Restaurant (A) | Phở Thìn (P) | Menu |
| 16 | The Home Pizza Nha Trang (A) | Johnny Steak House 1 (P) | Menu |
| 17 | Tiệm Phở Khói - Steamy Pho Restaurant (A) | Phuc An Hill - Restaurant (P) | Menu |
| 18 | NHÀ HÀNG CẢM [person redacted] (A) | Phở Lý Quốc Sư - Mai Xuân Thưởng (P) | Menu |
| 19 | Hủ Tiếu Khô Chay (A) | Kerala Palace Authentic Indian Restaurant (A) | — |
| 20 | Le Petit Chef - Nha Trang (A) | Bếp Nhà Thu (A) | — |

### Món Nhật

- **Catégorie** — Goen Restaurant
- **Spécialité** — Aucun
- **Menu** — Goen Restaurant · Mai Hương Restaurant - Nha Trang

Rayon V14 de 20 km. 18 candidats communs et 10 → 11 rapports.

| Rang | Candidat actuel | Candidat V14 | Preuve V14 |
|---:|---|---|---|
| 1 | Barrique Nha Trang (P) | Goen Restaurant (P) | Catégorie |
| 2 | HỦ TIẾU CHÂU LINH (P) | Mai Hương Restaurant - Nha Trang (P) | Menu |
| 3 | Bún Riêu Cô [person redacted] (P) | Barrique Nha Trang (A) | — |
| 4 | Cơm Gà Xối Mắm B-Food (P) | HỦ TIẾU CHÂU LINH (A) | — |
| 5 | Shabu Ssam BBQ Restaurant (P) | Bún Riêu Cô [person redacted] (A) | — |
| 6 | Kerala Palace Authentic Indian Restaurant (P) | Mì Hoành Thánh Phúc Ký (A) | — |
| 7 | Bếp Nhà Thu (P) | Cơm Gà Xối Mắm B-Food (A) | — |
| 8 | Bánh cuốn Quỳnh Hoa (A) | Shabu Ssam BBQ Restaurant (A) | — |
| 9 | Goen Restaurant (A) | Kerala Palace Authentic Indian Restaurant (A) | — |
| 10 | Tiệm Phở Khói - Steamy Pho Restaurant (A) | Bếp Nhà Thu (A) | — |
| 11 | Nhà hàng Green Home (P) | Bánh cuốn Quỳnh Hoa (A) | — |
| 12 | The Home Pizza Nha Trang (P) | Nhà hàng Green Home (A) | — |
| 13 | MaXi's (A) | The Home Pizza Nha Trang (A) | — |
| 14 | NHÀ HÀNG CẢM [person redacted] (A) | Tiệm Phở Khói - Steamy Pho Restaurant (A) | — |
| 15 | Hủ Tiếu Khô Chay (P) | MaXi's (A) | — |
| 16 | Le Petit Chef - Nha Trang (A) | NHÀ HÀNG CẢM [person redacted] (A) | — |
| 17 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (A) | Hủ Tiếu Khô Chay (A) | — |
| 18 | Cilantro Restaurant 2 (P) | Le Petit Chef - Nha Trang (A) | — |
| 19 | Phở Hát Giang (A) | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (A) | — |
| 20 | Bánh xèo Cô [person redacted] (A) | Cilantro Restaurant 2 (A) | — |

### Món chay

- **Catégorie** — Aucun
- **Spécialité** — Hủ Tiếu Khô Chay
- **Menu** — Hủ Tiếu Khô Chay · Nhà hàng Nha Trang xưa · Mắm Restaurant - Hidden Vietnamese Flavors · Bánh mì Út Thương · Luong Son Cang Restaurant · Bottega 26 · Johnny Steak House 1 · Phuc An Hill - Restaurant

Rayon V14 de 5 km. 15 candidats communs et 15 → 15 rapports.

| Rang | Candidat actuel | Candidat V14 | Preuve V14 |
|---:|---|---|---|
| 1 | Shabu Ssam BBQ Restaurant (P) | Hủ Tiếu Khô Chay (P) | Spécialité |
| 2 | Kerala Palace Authentic Indian Restaurant (P) | Nhà hàng Nha Trang xưa (P) | Menu |
| 3 | MaXi's (P) | Mắm Restaurant - Hidden Vietnamese Flavors (P) | Menu |
| 4 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (P) | Bánh mì Út Thương (P) | Menu |
| 5 | OPTIMIST Casual Cafe (P) | Luong Son Cang Restaurant (P) | Menu |
| 6 | Norden Steakhouse (P) | Bottega 26 (P) | Menu |
| 7 | Mắm Restaurant - Hidden Vietnamese Flavors (P) | Johnny Steak House 1 (P) | Menu |
| 8 | Barrique Nha Trang (A) | Shabu Ssam BBQ Restaurant (A) | — |
| 9 | HỦ TIẾU CHÂU LINH (A) | Kerala Palace Authentic Indian Restaurant (A) | — |
| 10 | Bún Riêu Cô [person redacted] (A) | MaXi's (A) | — |
| 11 | Little Corner Restaurant (P) | Phuc An Hill - Restaurant (P) | Menu |
| 12 | Bottega 26 (P) | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (A) | — |
| 13 | Phở Thìn (P) | OPTIMIST Casual Cafe (A) | — |
| 14 | Phuc An Hill - Restaurant (P) | Norden Steakhouse (A) | — |
| 15 | Smoky Pit_Meat Restaurant Texas BBQ (P) | Little Corner Restaurant (A) | — |
| 16 | Cơm Gà Xối Mắm B-Food (A) | Phở Thìn (A) | — |
| 17 | Bếp Nhà Thu (A) | Smoky Pit_Meat Restaurant Texas BBQ (A) | — |
| 18 | Bánh cuốn Quỳnh Hoa (A) | Barrique Nha Trang (A) | — |
| 19 | Nhà hàng Green Home (A) | HỦ TIẾU CHÂU LINH (A) | — |
| 20 | Goen Restaurant (A) | Bún Riêu Cô [person redacted] (A) | — |

### Sans catégorie précise

- **Catégorie** — Aucun
- **Spécialité** — Aucun
- **Menu** — Aucun

Rayon V14 de 5 km. 20 candidats communs et 10 → 10 rapports.

| Rang | Candidat actuel | Candidat V14 | Preuve V14 |
|---:|---|---|---|
| 1 | Barrique Nha Trang (P) | Barrique Nha Trang (P) | — |
| 2 | HỦ TIẾU CHÂU LINH (P) | HỦ TIẾU CHÂU LINH (P) | — |
| 3 | Bún Riêu Cô [person redacted] (P) | Bún Riêu Cô [person redacted] (P) | — |
| 4 | Cơm Gà Xối Mắm B-Food (P) | Cơm Gà Xối Mắm B-Food (P) | — |
| 5 | Shabu Ssam BBQ Restaurant (P) | Shabu Ssam BBQ Restaurant (P) | — |
| 6 | Kerala Palace Authentic Indian Restaurant (P) | Kerala Palace Authentic Indian Restaurant (P) | — |
| 7 | Bếp Nhà Thu (P) | Bếp Nhà Thu (P) | — |
| 8 | Bánh cuốn Quỳnh Hoa (A) | Bánh cuốn Quỳnh Hoa (A) | — |
| 9 | Goen Restaurant (A) | Goen Restaurant (A) | — |
| 10 | Tiệm Phở Khói - Steamy Pho Restaurant (A) | Tiệm Phở Khói - Steamy Pho Restaurant (A) | — |
| 11 | Nhà hàng Green Home (P) | Nhà hàng Green Home (P) | — |
| 12 | The Home Pizza Nha Trang (P) | The Home Pizza Nha Trang (P) | — |
| 13 | MaXi's (A) | MaXi's (A) | — |
| 14 | NHÀ HÀNG CẢM [person redacted] (A) | NHÀ HÀNG CẢM [person redacted] (A) | — |
| 15 | Hủ Tiếu Khô Chay (P) | Hủ Tiếu Khô Chay (P) | — |
| 16 | Le Petit Chef - Nha Trang (A) | Le Petit Chef - Nha Trang (A) | — |
| 17 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (A) | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (A) | — |
| 18 | Cilantro Restaurant 2 (P) | Cilantro Restaurant 2 (P) | — |
| 19 | Phở Hát Giang (A) | Phở Hát Giang (A) | — |
| 20 | Bánh xèo Cô [person redacted] (A) | Bánh xèo Cô [person redacted] (A) | — |

### Multicritère

Demande « Hải sản tươi, yên tĩnh, phù hợp gia đình, có máy lạnh ».

- **Catégorie** — I Restaurant · NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood · Luong Son Cang Restaurant · Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên
- **Spécialité** — I Restaurant · NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood · Luong Son Cang Restaurant · Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên · Bánh Canh [person redacted] - Mai Xuân Thưởng · Bánh Canh [person redacted] T&N · Bánh Canh [person redacted] Ân
- **Menu** — I Restaurant · NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood · Luong Son Cang Restaurant · Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên · Bánh Canh [person redacted] - Mai Xuân Thưởng · Bánh Canh [person redacted] T&N · Bánh Canh [person redacted] Ân · MaXi's · Kerala Palace Authentic Indian Restaurant · Nhà hàng Green Home · Tiệm Phở Khói - Steamy Pho Restaurant · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · OPTIMIST Casual Cafe · Norden Steakhouse · Mắm Restaurant - Hidden Vietnamese Flavors · TITO restaurant · Phuc An Hill - Restaurant · Shabu Ssam BBQ Restaurant · Nhà hàng Nha Trang xưa · Pinsa De Roma · Little Corner Restaurant · Bottega 26 · Smoky Pit_Meat Restaurant Texas BBQ · Barrique Nha Trang · Bún Riêu Cô [person redacted] · Goen Restaurant · The Home Pizza Nha Trang · Bánh Mì Hội An 1996 \| Traditional Banh [person redacted] · K.HOUSE Restaurant · Tiệm Mì Gia Thành Ký · Bún Chả Cô [person redacted] · Bánh xèo cô [person redacted] · Quán Bánh Canh - Bún Cá Hai Cá · Cháo lòng Bà [person redacted] · BUN CHA OBAMA . BUN OC HA NOI · Hủ tiếu Nam Vang Sa Đéc · Phở Thìn · Johnny Steak House 1 · Bún chả phố cổ Hà Nội · A Phát Restaurant · Cơm Sườn Chú - Grilled Pork Rice · Bún Cá Nguyên Loan · Bánh căn Thủy 34 B6 VCN Phước Hải

Rayon V14 de 5 km. 12 candidats communs et 18 → 14 rapports.

| Rang | Candidat actuel | Candidat V14 | Preuve V14 |
|---:|---|---|---|
| 1 | Tiệm Phở Khói - Steamy Pho Restaurant (P) | I Restaurant (P) | Catégorie |
| 2 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (P) | NHÀ HÀNG CẢM [person redacted] (P) | Catégorie |
| 3 | Mắm Restaurant - Hidden Vietnamese Flavors (P) | Mai Hương Restaurant - Nha Trang (P) | Catégorie |
| 4 | TITO restaurant (P) | Nhà hàng hải sản JJ Seafood (P) | Catégorie |
| 5 | I Restaurant (P) | Luong Son Cang Restaurant (P) | Catégorie |
| 6 | Shabu Ssam BBQ Restaurant (P) | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (P) | Catégorie |
| 7 | Nhà hàng Nha Trang xưa (P) | Bánh Canh [person redacted] - Mai Xuân Thưởng (P) | Spécialité |
| 8 | MaXi's (A) | Phở Hát Giang (A) | — |
| 9 | Kerala Palace Authentic Indian Restaurant (A) | HỦ TIẾU CHÂU LINH (A) | — |
| 10 | Nhà hàng Green Home (A) | Cơm Gà Xối Mắm B-Food (A) | — |
| 11 | Little Corner Restaurant (P) | Bánh Canh [person redacted] T&N (P) | Spécialité |
| 12 | The Home Pizza Nha Trang (P) | Bánh Canh [person redacted] Ân (P) | Spécialité |
| 13 | NHÀ HÀNG CẢM [person redacted] (P) | MaXi's (P) | Menu |
| 14 | Mai Hương Restaurant - Nha Trang (P) | Kerala Palace Authentic Indian Restaurant (P) | Menu |
| 15 | Nhà hàng hải sản JJ Seafood (P) | Nhà hàng Green Home (P) | Menu |
| 16 | K.HOUSE Restaurant (P) | Tiệm Phở Khói - Steamy Pho Restaurant (P) | Menu |
| 17 | Luong Son Cang Restaurant (P) | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (P) | Menu |
| 18 | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (P) | OPTIMIST Casual Cafe (P) | Menu |
| 19 | Hủ tiếu Nam Vang Sa Đéc (P) | Norden Steakhouse (P) | Menu |
| 20 | Bún chả phố cổ Hà Nội (P) | Mắm Restaurant - Hidden Vietnamese Flavors (P) | Menu |

## Validation technique

Les 26 tests ciblés passent. Ils couvrent notamment la priorité des preuves, les horaires et la zone, les critères obligatoires, les variantes culinaires, la limite de vingt restaurants et la résolution des plats par menu. Un test avec fournisseur simulé vérifie l’utilisation de **Terra Medium** uniquement sur le canal de test ainsi que son cache distinct. Les sept scénarios utilisent zéro appel modèle. Le classement final et la qualité des justifications Terra restent à évaluer en conditions réelles.

Le test charge le catalogue HOME Reviews dans une transaction de lecture seule. Les données brutes restent locales. Le JSON partagé contient les listes d’établissements, certains libellés de menus publics et les mesures, sans corps d’avis, identifiants internes d’établissements ou coordonnées d’utilisateur. La branche de test contient le code et les résultats. Aucun déploiement n’a été effectué.

**Rejouer hors ligne**

Récupérer localement le bundle Edge v8 de référence et conserver ses fichiers voisins. Exporter dans un fichier privé le résultat JSON de cette lecture du catalogue.

```sql
begin isolation level repeatable read read only;
select statement_timestamp() as observed_at,
       current_setting('transaction_read_only') as read_only,
       public.restaurant_light_v12_helpeat_source('vi') as catalogue;
rollback;
```

```sh
node scripts/audit-light-v12-v14.ts <instantane-json-prive> <module-V12-v8> > resultats.json
```

[Résultats détaillés au format JSON](resultats.json)
