# Helpeat Light V12 V14 — Configuration C

**C conserve les économies de B sur les sept recherches rejouées.** Elle transmet 61 976 tokens estimés, soit 713 de moins que B et une baisse de 41,54 % par rapport à A.

Comparaison hors ligne sur le même instantané V14 de Nha Trang. Le banc vérifie l’empreinte du fichier et reproduit les listes et les tokens estimés de A et B depuis la [campagne précédente](adaptatif.md). A correspond au lot fixe de vingt avec les faux positifs déjà corrigés. B correspond à l’adaptatif testé avec Terra Medium. C ajoute les règles ci-dessous au format compact et à la présélection adaptative.

## Règles testées

- **Multicritère.** Le moteur suit l’ordre catégorie, spécialité, menu. Si la liste principale contient moins de deux options documentées pour un souhait pratique, le moteur garde jusqu’à deux choix qui couvrent ce souhait et disposent d’une correspondance culinaire. Les critères obligatoires gardent leur rôle de filtre.
- **Végétarien.** Les libellés explicites comme Veg Korma, Vegetarian Cannelloni, veggie, végé et chay servent de preuve de menu. Un intitulé de rubrique, une mention ambiguë ou un simple indicateur d’option végétarienne sans plat documenté ne suffit pas. Le test garde les tons vietnamiens.
- **Alternatives.** Une alternative est retenue si un plat publié ou un autre souhait confirmé apporte un lien concret. Pour la demande végétarienne, une preuve culinaire directe est exigée. Le total peut rester sous dix.
- **Découverte.** Après les premiers établissements du classement, la liste privilégie un représentant de chaque cuisine déclarée absente du lot, puis des spécialités et styles documentés au menu. La présélection conserve une place de comparaison supplémentaire lorsqu’elle est disponible.
- **Réserves.** Le format compact désigne les observations négatives pertinentes par leur position dans le rapport déjà transmis. La musique live est signalée comme une caractéristique de la fiche, avec horaire inconnu. La réponse serveur réintègre ces réserves même si la réponse simulée les omet.

## Résultats

| Recherche | Candidats A / B / C | Tokens estimés A / B / C | Choix C principaux + alternatives |
|---|---:|---:|---:|
| Hải sản | 20 / 12 / 9 | 14 806 / 7 423 / 6 594 | 7 + 0 |
| Pizza | 20 / 10 / 9 | 14 618 / 8 397 / 8 830 | 7 + 2 |
| Steak | 20 / 15 / 15 | 17 495 / 14 064 / 15 630 | 7 + 3 |
| Món Nhật | 20 / 10 / 8 | 13 378 / 7 535 / 8 355 | 2 + 6 |
| Món chay | 20 / 10 / 5 | 17 249 / 9 833 / 4 419 | 5 + 0 |
| Sans catégorie précise | 20 / 10 / 11 | 12 537 / 7 904 / 9 034 | 7 + 3 |
| Multicritère | 20 / 12 / 12 | 15 935 / 7 533 / 9 114 | 7 + 1 |

| Total | A | B | C |
|---|---:|---:|---:|
| Candidats | 140 | 79 | 69 |
| Entrées de menus | 4 067 | 2 247 | 2 232 |
| Rapports HOME Reviews dans les lots | 88 | 49 | 52 |
| Tokens estimés | 106 018 | 62 689 | 61 976 |

Les tokens couvrent le prompt, le JSON d’entrée et le schéma, mesurés avec o200k_base. Les tokens en sortie et l’enrobage OpenAI sont exclus. Les écarts de volume entre scénarios viennent de la composition des lots et des menus complets.

## Pertinence et informations conservées

- **Hải sản** — C garde le même groupe de choix directs et retire trois alternatives qui n’avaient aucun lien documenté avec les fruits de mer.
- **Pizza** — Le lot propose les sept choix principaux et deux alternatives. Les pâtes de TITO et les gnocchis de Barrique fournissent un lien culinaire concret.
- **Steak** — Les alternatives gardent un lien par un plat au menu. Les grillades de bœuf de Shabu Ssam, les côtes de Stockholm Bistro et le Hamburger Steak de Goen sont des alternatives, chacun avec son libellé réel.
- **Món Nhật** — Goen et Mai Hương forment le groupe principal. Green Home, TITO et Little Corner apportent des plats teriyaki ou tataki. Les autres alternatives ont des plats coréens au menu, dont du riz mélangé coréen et du bulgogi. Mì Hoành Thánh Phúc Ký sort de la sélection. Les menus complets de certains nouveaux candidats expliquent le volume supérieur à B.
- **Món chay** — Kerala Palace rejoint les quatre établissements qui proposaient déjà un plat explicitement végétarien. Les cinq anciennes alternatives sans plat végétarien documenté sont retirées.
- **Sans catégorie précise** — C maintient les premiers restaurants bien classés et sélectionne aussi des cuisines déclarées peu représentées. Goen apporte la cuisine japonaise, MaXi’s la cuisine italienne et Stockholm Bistro la cuisine scandinave. Les marqueurs de menu et de spécialité ajoutent des formats comme la cuisine française, les fruits de mer et le steak.
- **Multicritère** — MaXi’s et Green Home reviennent parmi les candidats du groupe principal grâce aux observations sur la climatisation et aux autres souhaits documentés. Le lien culinaire par leur menu reste explicite. Phở Hát Giang reste une alternative pour le critère familial. La musique live d’I Restaurant est restituée avec un horaire à confirmer.

Kerala Palace fournit 9 libellés Veg vérifiés dans le menu, dont Veg Korma, Veg Chettinadu et Veg Samoosa. Les plats qualifiés ainsi le sont selon le libellé publié. L’instantané ne documente pas les ingrédients de chaque recette.

En découverte, C présente 9 profils culinaires documentés par les catégories, spécialités ou menus, contre 6 pour B. Les cuisines déclarées passent de 2 à 7.

Le scénario multicritère a restitué 11 mentions pertinentes dans le résultat serveur simulé. Les rapports et les menus complets ont été redécodés et comparés à la source. Le banc vérifie séparément les notes et nombres d’avis HOME Reviews. La restitution a été vérifiée avec des réponses simulées volontairement dépourvues de réserves.

## Candidats A, B et C

### Hải sản

- **Ajouts de C par rapport à B** — Aucun
- **Retraits de C par rapport à B** — HỦ TIẾU CHÂU LINH · Cơm Gà Xối Mắm B-Food · Bếp Nhà Thu

| Rang de présélection | A | B | C |
|---:|---|---|---|
| 1 | NHÀ HÀNG CẢM [person redacted] (principal) | NHÀ HÀNG CẢM [person redacted] (principal) | NHÀ HÀNG CẢM [person redacted] (principal) |
| 2 | Mai Hương Restaurant - Nha Trang (principal) | Mai Hương Restaurant - Nha Trang (principal) | Mai Hương Restaurant - Nha Trang (principal) |
| 3 | Nhà hàng hải sản JJ Seafood (principal) | Nhà hàng hải sản JJ Seafood (principal) | Nhà hàng hải sản JJ Seafood (principal) |
| 4 | Luong Son Cang Restaurant (principal) | Luong Son Cang Restaurant (principal) | Luong Son Cang Restaurant (principal) |
| 5 | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (principal) | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (principal) | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (principal) |
| 6 | I Restaurant (principal) | I Restaurant (principal) | I Restaurant (principal) |
| 7 | Bánh Canh [person redacted] - Mai Xuân Thưởng (principal) | Bánh Canh [person redacted] - Mai Xuân Thưởng (principal) | Bánh Canh [person redacted] - Mai Xuân Thưởng (principal) |
| 8 | HỦ TIẾU CHÂU LINH (alternative) | HỦ TIẾU CHÂU LINH (alternative) | Bánh Canh [person redacted] T&N (principal) |
| 9 | Cơm Gà Xối Mắm B-Food (alternative) | Cơm Gà Xối Mắm B-Food (alternative) | Bánh Canh [person redacted] Ân (principal) |
| 10 | Bếp Nhà Thu (alternative) | Bếp Nhà Thu (alternative) | — |
| 11 | Bánh Canh [person redacted] T&N (principal) | Bánh Canh [person redacted] T&N (principal) | — |
| 12 | Bánh Canh [person redacted] Ân (principal) | Bánh Canh [person redacted] Ân (principal) | — |
| 13 | Barrique Nha Trang (principal) | — | — |
| 14 | Bún Riêu Cô [person redacted] (principal) | — | — |
| 15 | Shabu Ssam BBQ Restaurant (principal) | — | — |
| 16 | Kerala Palace Authentic Indian Restaurant (principal) | — | — |
| 17 | Nhà hàng Green Home (principal) | — | — |
| 18 | Goen Restaurant (principal) | — | — |
| 19 | The Home Pizza Nha Trang (principal) | — | — |
| 20 | Tiệm Phở Khói - Steamy Pho Restaurant (principal) | — | — |

### Pizza

- **Ajouts de C par rapport à B** — TITO restaurant
- **Retraits de C par rapport à B** — HỦ TIẾU CHÂU LINH · Bún Riêu Cô [person redacted]

| Rang de présélection | A | B | C |
|---:|---|---|---|
| 1 | MaXi's (principal) | MaXi's (principal) | MaXi's (principal) |
| 2 | Bottega 26 (principal) | Bottega 26 (principal) | Bottega 26 (principal) |
| 3 | Bếp Nhà Thu (principal) | Bếp Nhà Thu (principal) | Bếp Nhà Thu (principal) |
| 4 | The Home Pizza Nha Trang (principal) | The Home Pizza Nha Trang (principal) | The Home Pizza Nha Trang (principal) |
| 5 | Pinsa De Roma (principal) | Pinsa De Roma (principal) | Pinsa De Roma (principal) |
| 6 | K.HOUSE Restaurant (principal) | K.HOUSE Restaurant (principal) | K.HOUSE Restaurant (principal) |
| 7 | Johnny Steak House 1 (principal) | Johnny Steak House 1 (principal) | Johnny Steak House 1 (principal) |
| 8 | Barrique Nha Trang (alternative) | Barrique Nha Trang (alternative) | Barrique Nha Trang (alternative) |
| 9 | HỦ TIẾU CHÂU LINH (alternative) | HỦ TIẾU CHÂU LINH (alternative) | TITO restaurant (alternative) |
| 10 | Bún Riêu Cô [person redacted] (alternative) | Bún Riêu Cô [person redacted] (alternative) | — |
| 11 | Cơm Gà Xối Mắm B-Food (alternative) | — | — |
| 12 | Shabu Ssam BBQ Restaurant (alternative) | — | — |
| 13 | Kerala Palace Authentic Indian Restaurant (alternative) | — | — |
| 14 | Bánh cuốn Quỳnh Hoa (alternative) | — | — |
| 15 | Nhà hàng Green Home (alternative) | — | — |
| 16 | Goen Restaurant (alternative) | — | — |
| 17 | Tiệm Phở Khói - Steamy Pho Restaurant (alternative) | — | — |
| 18 | NHÀ HÀNG CẢM [person redacted] (alternative) | — | — |
| 19 | Hủ Tiếu Khô Chay (alternative) | — | — |
| 20 | Le Petit Chef - Nha Trang (alternative) | — | — |

### Steak

- **Ajouts de C par rapport à B** — Goen Restaurant · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang
- **Retraits de C par rapport à B** — Bún Riêu Cô [person redacted] · Cơm Gà Xối Mắm B-Food

| Rang de présélection | A | B | C |
|---:|---|---|---|
| 1 | MaXi's (principal) | MaXi's (principal) | MaXi's (principal) |
| 2 | Norden Steakhouse (principal) | Norden Steakhouse (principal) | Norden Steakhouse (principal) |
| 3 | Smoky Pit_Meat Restaurant Texas BBQ (principal) | Smoky Pit_Meat Restaurant Texas BBQ (principal) | Smoky Pit_Meat Restaurant Texas BBQ (principal) |
| 4 | Barrique Nha Trang (principal) | Barrique Nha Trang (principal) | Barrique Nha Trang (principal) |
| 5 | HỦ TIẾU CHÂU LINH (principal) | HỦ TIẾU CHÂU LINH (principal) | HỦ TIẾU CHÂU LINH (principal) |
| 6 | Nhà hàng Green Home (principal) | Nhà hàng Green Home (principal) | Nhà hàng Green Home (principal) |
| 7 | Tiệm Phở Khói - Steamy Pho Restaurant (principal) | Tiệm Phở Khói - Steamy Pho Restaurant (principal) | Tiệm Phở Khói - Steamy Pho Restaurant (principal) |
| 8 | Bún Riêu Cô [person redacted] (alternative) | Bún Riêu Cô [person redacted] (alternative) | Shabu Ssam BBQ Restaurant (alternative) |
| 9 | Cơm Gà Xối Mắm B-Food (alternative) | Cơm Gà Xối Mắm B-Food (alternative) | Goen Restaurant (alternative) |
| 10 | Shabu Ssam BBQ Restaurant (alternative) | Shabu Ssam BBQ Restaurant (alternative) | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (alternative) |
| 11 | TITO restaurant (principal) | TITO restaurant (principal) | TITO restaurant (principal) |
| 12 | K.HOUSE Restaurant (principal) | K.HOUSE Restaurant (principal) | K.HOUSE Restaurant (principal) |
| 13 | Johnny Steak House 1 (principal) | Johnny Steak House 1 (principal) | Johnny Steak House 1 (principal) |
| 14 | Phuc An Hill - Restaurant (principal) | Phuc An Hill - Restaurant (principal) | Phuc An Hill - Restaurant (principal) |
| 15 | Phở Lý Quốc Sư - Mai Xuân Thưởng (principal) | Phở Lý Quốc Sư - Mai Xuân Thưởng (principal) | Phở Lý Quốc Sư - Mai Xuân Thưởng (principal) |
| 16 | Kerala Palace Authentic Indian Restaurant (alternative) | — | — |
| 17 | Bếp Nhà Thu (alternative) | — | — |
| 18 | Bánh cuốn Quỳnh Hoa (alternative) | — | — |
| 19 | Goen Restaurant (alternative) | — | — |
| 20 | The Home Pizza Nha Trang (alternative) | — | — |

### Món Nhật

- **Ajouts de C par rapport à B** — Nhà hàng Green Home · TITO restaurant · Little Corner Restaurant · MaXi's · K.HOUSE Restaurant
- **Retraits de C par rapport à B** — Barrique Nha Trang · HỦ TIẾU CHÂU LINH · Bún Riêu Cô [person redacted] · Mì Hoành Thánh Phúc Ký · Cơm Gà Xối Mắm B-Food · Shabu Ssam BBQ Restaurant · Kerala Palace Authentic Indian Restaurant

| Rang de présélection | A | B | C |
|---:|---|---|---|
| 1 | Goen Restaurant (principal) | Goen Restaurant (principal) | Goen Restaurant (principal) |
| 2 | Mai Hương Restaurant - Nha Trang (principal) | Mai Hương Restaurant - Nha Trang (principal) | Mai Hương Restaurant - Nha Trang (principal) |
| 3 | Barrique Nha Trang (alternative) | Barrique Nha Trang (alternative) | Nhà hàng Green Home (alternative) |
| 4 | HỦ TIẾU CHÂU LINH (alternative) | HỦ TIẾU CHÂU LINH (alternative) | TITO restaurant (alternative) |
| 5 | Bún Riêu Cô [person redacted] (alternative) | Bún Riêu Cô [person redacted] (alternative) | Little Corner Restaurant (alternative) |
| 6 | Mì Hoành Thánh Phúc Ký (alternative) | Mì Hoành Thánh Phúc Ký (alternative) | Bếp Nhà Thu (alternative) |
| 7 | Cơm Gà Xối Mắm B-Food (alternative) | Cơm Gà Xối Mắm B-Food (alternative) | MaXi's (alternative) |
| 8 | Shabu Ssam BBQ Restaurant (alternative) | Shabu Ssam BBQ Restaurant (alternative) | K.HOUSE Restaurant (alternative) |
| 9 | Kerala Palace Authentic Indian Restaurant (alternative) | Kerala Palace Authentic Indian Restaurant (alternative) | — |
| 10 | Bếp Nhà Thu (alternative) | Bếp Nhà Thu (alternative) | — |
| 11 | Bánh cuốn Quỳnh Hoa (alternative) | — | — |
| 12 | Nhà hàng Green Home (alternative) | — | — |
| 13 | The Home Pizza Nha Trang (alternative) | — | — |
| 14 | Tiệm Phở Khói - Steamy Pho Restaurant (alternative) | — | — |
| 15 | MaXi's (alternative) | — | — |
| 16 | NHÀ HÀNG CẢM [person redacted] (alternative) | — | — |
| 17 | Hủ Tiếu Khô Chay (alternative) | — | — |
| 18 | Le Petit Chef - Nha Trang (alternative) | — | — |
| 19 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (alternative) | — | — |
| 20 | Cilantro Restaurant 2 (alternative) | — | — |

### Món chay

- **Ajouts de C par rapport à B** — Aucun
- **Retraits de C par rapport à B** — Shabu Ssam BBQ Restaurant · MaXi's · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · OPTIMIST Casual Cafe · Norden Steakhouse

| Rang de présélection | A | B | C |
|---:|---|---|---|
| 1 | Hủ Tiếu Khô Chay (principal) | Hủ Tiếu Khô Chay (principal) | Hủ Tiếu Khô Chay (principal) |
| 2 | Mắm Restaurant - Hidden Vietnamese Flavors (principal) | Mắm Restaurant - Hidden Vietnamese Flavors (principal) | Kerala Palace Authentic Indian Restaurant (principal) |
| 3 | Bánh mì Út Thương (principal) | Bánh mì Út Thương (principal) | Mắm Restaurant - Hidden Vietnamese Flavors (principal) |
| 4 | Bottega 26 (principal) | Bottega 26 (principal) | Bánh mì Út Thương (principal) |
| 5 | Shabu Ssam BBQ Restaurant (alternative) | Shabu Ssam BBQ Restaurant (alternative) | Bottega 26 (principal) |
| 6 | Kerala Palace Authentic Indian Restaurant (alternative) | Kerala Palace Authentic Indian Restaurant (alternative) | — |
| 7 | MaXi's (alternative) | MaXi's (alternative) | — |
| 8 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (alternative) | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (alternative) | — |
| 9 | OPTIMIST Casual Cafe (alternative) | OPTIMIST Casual Cafe (alternative) | — |
| 10 | Norden Steakhouse (alternative) | Norden Steakhouse (alternative) | — |
| 11 | Little Corner Restaurant (alternative) | — | — |
| 12 | Phở Thìn (alternative) | — | — |
| 13 | Phuc An Hill - Restaurant (alternative) | — | — |
| 14 | Smoky Pit_Meat Restaurant Texas BBQ (alternative) | — | — |
| 15 | Barrique Nha Trang (alternative) | — | — |
| 16 | HỦ TIẾU CHÂU LINH (alternative) | — | — |
| 17 | Bún Riêu Cô [person redacted] (alternative) | — | — |
| 18 | Mì Hoành Thánh Phúc Ký (alternative) | — | — |
| 19 | Cơm Gà Xối Mắm B-Food (alternative) | — | — |
| 20 | Bếp Nhà Thu (alternative) | — | — |

### Sans catégorie précise

- **Ajouts de C par rapport à B** — MaXi's · NHÀ HÀNG CẢM [person redacted] · Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · Norden Steakhouse · Mai Hương Restaurant - Nha Trang
- **Retraits de C par rapport à B** — Cơm Gà Xối Mắm B-Food · Shabu Ssam BBQ Restaurant · Bánh cuốn Quỳnh Hoa · Tiệm Phở Khói - Steamy Pho Restaurant

| Rang de présélection | A | B | C |
|---:|---|---|---|
| 1 | Barrique Nha Trang (principal) | Barrique Nha Trang (principal) | Barrique Nha Trang (principal) |
| 2 | HỦ TIẾU CHÂU LINH (principal) | HỦ TIẾU CHÂU LINH (principal) | HỦ TIẾU CHÂU LINH (principal) |
| 3 | Bún Riêu Cô [person redacted] (principal) | Bún Riêu Cô [person redacted] (principal) | Bún Riêu Cô [person redacted] (principal) |
| 4 | Cơm Gà Xối Mắm B-Food (principal) | Cơm Gà Xối Mắm B-Food (principal) | Kerala Palace Authentic Indian Restaurant (principal) |
| 5 | Shabu Ssam BBQ Restaurant (principal) | Shabu Ssam BBQ Restaurant (principal) | Goen Restaurant (principal) |
| 6 | Kerala Palace Authentic Indian Restaurant (principal) | Kerala Palace Authentic Indian Restaurant (principal) | MaXi's (principal) |
| 7 | Bếp Nhà Thu (principal) | Bếp Nhà Thu (principal) | NHÀ HÀNG CẢM [person redacted] (principal) |
| 8 | Bánh cuốn Quỳnh Hoa (alternative) | Bánh cuốn Quỳnh Hoa (alternative) | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (alternative) |
| 9 | Goen Restaurant (alternative) | Goen Restaurant (alternative) | Bếp Nhà Thu (alternative) |
| 10 | Tiệm Phở Khói - Steamy Pho Restaurant (alternative) | Tiệm Phở Khói - Steamy Pho Restaurant (alternative) | Norden Steakhouse (alternative) |
| 11 | Nhà hàng Green Home (principal) | — | Mai Hương Restaurant - Nha Trang (alternative) |
| 12 | The Home Pizza Nha Trang (principal) | — | — |
| 13 | MaXi's (alternative) | — | — |
| 14 | NHÀ HÀNG CẢM [person redacted] (alternative) | — | — |
| 15 | Hủ Tiếu Khô Chay (principal) | — | — |
| 16 | Le Petit Chef - Nha Trang (alternative) | — | — |
| 17 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (alternative) | — | — |
| 18 | Cilantro Restaurant 2 (principal) | — | — |
| 19 | Phở Hát Giang (alternative) | — | — |
| 20 | Bánh xèo Cô [person redacted] (alternative) | — | — |

### Multicritère

- **Ajouts de C par rapport à B** — MaXi's · Nhà hàng Green Home
- **Retraits de C par rapport à B** — HỦ TIẾU CHÂU LINH · Cơm Gà Xối Mắm B-Food

| Rang de présélection | A | B | C |
|---:|---|---|---|
| 1 | I Restaurant (principal) | I Restaurant (principal) | I Restaurant (principal) |
| 2 | NHÀ HÀNG CẢM [person redacted] (principal) | NHÀ HÀNG CẢM [person redacted] (principal) | NHÀ HÀNG CẢM [person redacted] (principal) |
| 3 | Mai Hương Restaurant - Nha Trang (principal) | Mai Hương Restaurant - Nha Trang (principal) | Mai Hương Restaurant - Nha Trang (principal) |
| 4 | Nhà hàng hải sản JJ Seafood (principal) | Nhà hàng hải sản JJ Seafood (principal) | Nhà hàng hải sản JJ Seafood (principal) |
| 5 | Luong Son Cang Restaurant (principal) | Luong Son Cang Restaurant (principal) | Luong Son Cang Restaurant (principal) |
| 6 | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (principal) | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (principal) | Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên (principal) |
| 7 | Bánh Canh [person redacted] - Mai Xuân Thưởng (principal) | Bánh Canh [person redacted] - Mai Xuân Thưởng (principal) | Bánh Canh [person redacted] - Mai Xuân Thưởng (principal) |
| 8 | Phở Hát Giang (alternative) | Phở Hát Giang (alternative) | Phở Hát Giang (alternative) |
| 9 | HỦ TIẾU CHÂU LINH (alternative) | HỦ TIẾU CHÂU LINH (alternative) | MaXi's (principal) |
| 10 | Cơm Gà Xối Mắm B-Food (alternative) | Cơm Gà Xối Mắm B-Food (alternative) | Nhà hàng Green Home (principal) |
| 11 | Bánh Canh [person redacted] T&N (principal) | Bánh Canh [person redacted] T&N (principal) | Bánh Canh [person redacted] T&N (principal) |
| 12 | Bánh Canh [person redacted] Ân (principal) | Bánh Canh [person redacted] Ân (principal) | Bánh Canh [person redacted] Ân (principal) |
| 13 | MaXi's (principal) | — | — |
| 14 | Kerala Palace Authentic Indian Restaurant (principal) | — | — |
| 15 | Nhà hàng Green Home (principal) | — | — |
| 16 | Tiệm Phở Khói - Steamy Pho Restaurant (principal) | — | — |
| 17 | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang (principal) | — | — |
| 18 | OPTIMIST Casual Cafe (principal) | — | — |
| 19 | Norden Steakhouse (principal) | — | — |
| 20 | Mắm Restaurant - Hidden Vietnamese Flavors (principal) | — | — |

## Validation

Les 34 tests ciblés passent. Les sept relectures utilisent uniquement l’instantané déjà archivé. La présélection C et la restitution des réserves sont vérifiées localement. Le classement final et les suggestions que Terra Medium produira avec C restent à évaluer en conditions réelles.

```sh
node scripts/audit-light-v12-v14-refined.ts <instantane-json-prive> > configuration-c.json
```

Aucun appel IA payant ni déploiement. [Données détaillées](configuration-c.json)
