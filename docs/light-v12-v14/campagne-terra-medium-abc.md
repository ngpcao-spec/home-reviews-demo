# Helpeat Light V12 V14 — Comparatif Terra Medium A, B et C

Les **sept appels de C** ont réussi. C retrouve les choix perdus dans les scénarios visés, présente cinq choix végétariens documentés et restitue la musique live d’I Restaurant. Sur les sept recherches, C coûte **6,47 % de moins que B** aux tarifs estimés. Les résultats montrent aussi un écart entre une alternative bien présélectionnée et les plats que Terra choisit dans son menu.

## Protocole

A et B proviennent de la [campagne archivée](campagne-terra-medium.md). Les sept appels de C reprennent l’instantané V14 de Nha Trang et les recherches de la [simulation C](configuration-c.md). Le banc vérifie l’empreinte de l’instantané, le nombre de candidats, les groupes, les menus complets et l’empreinte des instructions de C. L’archivage utilise les instructions déjà présentes dans la configuration C et n’ajoute aucun changement de prompt, de menu ou de rapport.

Les requêtes utilisent GPT-6.1 Terra Medium et le format compact. C fixe une allocation par recherche, de cinq à dix résultats, selon les preuves de correspondance. Les sept réponses utilisent cette allocation. Les corrections de C portent à la fois sur les candidats, les alternatives et les réserves transmises. La comparaison évalue cette configuration complète.

## Mesures A, B et C

| Mesure sur sept recherches | A · 20 maximum | B · Adaptative | C · Adaptative affinée |
|---|---:|---:|---:|
| Candidats | 140 | 79 | 69 |
| Restaurants recommandés | 70 | 70 | 57 |
| Plats vérifiés dans les menus | 154 | 163 | 129 |
| Tokens entrants | 105 703 | 62 374 | 61 661 |
| Tokens sortants | 9 413 | 9 775 | 8 312 |
| Tokens de raisonnement inclus dans la sortie | 3 499 | 3 599 | 3 075 |
| Coût estimé | 0,1791885 USD | 0,12683725 USD | 0,118631 USD |
| Temps IA moyen | 19,085 s | 19,121 s | 17,2 s |
| Temps total moyen | 19,292 s | 19,306 s | 17,646 s |

L’écart moyen de temps total est de 8,6 % en faveur de C sur ces exécutions. A et B ont été appelées par paires. C a traité deux scénarios en parallèle, puis le dernier seul. Chaque case repose sur une réponse. Le volume de résultats et la variabilité de l’exécution influencent les coûts et la durée.

Le coût est une estimation fondée sur les tokens réellement mesurés, y compris les écritures de cache. Le temps IA couvre l’échange fournisseur. Le temps total couvre l’appel complet à la route de test, hors préparation locale des données figées. [Tarifs GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

| Recherche | Candidats / résultats A · B · C | Entrée / sortie / raisonnement C | Coût C | Durée IA C | Temps total C |
|---|---|---:|---:|---:|---:|
| Hải sản | 20 / 10 · 12 / 10 · 9 / 7 | 6 549 / 1 231 / 516 | 0,0143405 USD | 19,652 s | 19,931 s |
| Pizza | 20 / 10 · 10 / 10 · 9 / 9 | 8 785 / 1 239 / 398 | 0,0171755 USD | 21,267 s | 21,575 s |
| Steak | 20 / 10 · 15 / 10 · 15 / 10 | 15 585 / 1 351 / 457 | 0,0262355 USD | 19,792 s | 20,198 s |
| Món Nhật | 20 / 10 · 10 / 10 · 8 / 8 | 8 310 / 1 101 / 403 | 0,01589175 USD | 13,205 s | 13,377 s |
| Món chay | 20 / 10 · 10 / 10 · 5 / 5 | 4 374 / 773 / 355 | 0,00933175 USD | 11,152 s | 11,95 s |
| Sans catégorie précise | 20 / 10 · 10 / 10 · 11 / 10 | 8 989 / 1 249 / 483 | 0,0174805 USD | 19,116 s | 19,929 s |
| Multicritère | 20 / 10 · 12 / 10 · 12 / 8 | 9 069 / 1 368 / 463 | 0,0181755 USD | 16,213 s | 16,563 s |

## Pertinence des résultats

| Recherche | Restaurants en commun avec C, A / B | Lecture qualitative |
|---|---:|---|
| Hải sản | 3 / 7 | Les trois versions placent les mêmes restaurants aux trois premiers rangs, dans le même ordre. C retrouve les sept choix principaux de B. Elle s’arrête à sept et conserve des plats de fruits de mer vérifiés. Terra présente la musique forte chez Mai Hương comme un avis et indique que le programme des concerts reste inconnu. |
| Pizza | 8 / 8 | Les trois versions retrouvent les sept mêmes choix principaux, dans le même ordre. C garde Barrique, qui suggère ses gnocchis, et ajoute TITO pour ses pâtes documentées. Les deux sont clairement annoncés comme alternatives. |
| Steak | 8 / 7 | Les trois trios de tête sont identiques. C propose des pièces de bœuf réellement inscrites au menu, y compris chez Tiệm Phở Khói. Shabu Ssam, Goen et Stockholm Bistro restent des alternatives de grillade, galette ou côtes de bœuf. |
| Món Nhật | 4 / 3 | Goen et Mai Hương gardent les deux premières places. Green Home passe de deuxième alternative avec A à première avec C, avec deux teriyakis vérifiés. B ne l’avait pas dans ses résultats. C s’arrête à huit. Cinq des six alternatives proposent au moins un plat lié à une préparation japonaise ou à la cuisine coréenne. Terra préfère toutefois le ribeye et les spaghetti de MaXi’s à son Beef Bulgogi with Rice, alors que le bulgogi était le lien documenté qui avait justifié sa présélection. |
| Món chay | 5 / 5 | Kerala Palace remonte de la cinquième place, dans les alternatives A et B, à la deuxième place dans les choix principaux de C. Terra propose Veg Korma, Veg Samoosa et Veg Vindaloo, tous présents au menu. C conserve les cinq établissements qui ont donné lieu à une suggestion végétarienne documentée et retire les cinq qui n’en avaient reçu aucune. Les plats avec œuf ou fromage restent identifiés. |
| Sans catégorie précise | 5 / 5 | C propose notamment Kerala, Barrique et Goen dans le trio de tête, puis ajoute des profils italiens et vietnamiens et des alternatives scandinaves, fruits de mer et steak. Les recommandations couvrent huit profils culinaires documentés, contre six avec A et B, d’après les mêmes catégories, spécialités et marqueurs de menu. |
| Multicritère | 8 / 6 | Green Home remonte au premier rang comme avec A. MaXi’s est quatrième, contre troisième avec A. Les deux étaient absents de B. Les justifications s’appuient sur les avis documentant la climatisation et les plats de fruits de mer du menu. Terra relève la musique live d’I Restaurant et de Mai Hương, le bruit à Mai Hương et la climatisation parfois éteinte chez Bánh Canh Miền Biển. La capacité pour six personnes reste à confirmer. Le serveur garantit la restitution des réserves et peut répéter une observation déjà paraphrasée par Terra. |

Les 129 références de plats de C ont été vérifiées à la position exacte du menu du restaurant correspondant dans l’instantané. La correspondance de menu atteste le libellé publié. La disponibilité au service reste une information distincte.

## Réponses complètes de C

Les justifications et réserves originales sont en vietnamien. Le JSON conserve pour chaque cas les réserves émises par Terra et celles qui apparaissent dans le résultat serveur. Les 14 classements A et B y figurent également, avec les mesures déjà archivées.

### C1 · Hải sản

**Trio de tête A** — NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood

**Trio de tête B** — NHÀ HÀNG CẢM [person redacted] · Mai Hương Restaurant - Nha Trang · Nhà hàng hải sản JJ Seafood

**Classement C**

**1. NHÀ HÀNG CẢM [person redacted]** · Principal

- Justification — Gần nhất trong các lựa chọn hải sản đa dạng, cách 0,41 km; phù hợp cho bữa tối hai người với thực đơn nhiều món cá, mực và sò.
- Plats vérifiés — Mì Quảng hải sản · Mực chiên giòn · Sò điệp nướng phô mai
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Chuyên hải sản, có nhiều món để hai người chọn và cách 1,23 km. Các đánh giá khen hải sản tươi và nhân viên hỗ trợ chọn món.
- Plats vérifiés — LẨU THÁI HẢI SẢN · Mì Xào Hải Sản · MIẾN XÀO GHẸ
- Réserves Terra — Một khách phản ánh nhạc quá lớn; nhà hàng có nhạc sống nhưng chưa rõ lịch diễn.
- Informations à vérifier — Aucune précision ajoutée

**3. Nhà hàng hải sản JJ Seafood** · Principal

- Justification — Chuyên hải sản, cách 0,53 km, với thực đơn phong phú gồm mực, sò và tôm. Có khách khen món ăn tươi ngon.
- Plats vérifiés — Mực cơm chiên giòn · Sò điệp nướng mỡ hành · Tôm sú nướng muối ớt xanh
- Réserves Terra — Một số khách phản ánh quán nóng; cũng có ý kiến về nhạc lớn và mùi khói bám quần áo. · Một số khách phản ánh bị nhắc viết đánh giá.
- Informations à vérifier — Aucune précision ajoutée

**4. Bánh Canh [person redacted] - Mai Xuân Thưởng** · Principal

- Justification — Lựa chọn chuyên bánh canh cua, có nhiều phiên bản hải sản và mở cửa trong khung giờ dự kiến; cách 4,28 km.
- Plats vérifiés — Bánh canh cua + mực · Bánh canh cua + tôm tít · Bánh canh cua đặc biệt
- Réserves Terra — Khung giờ được ghi nhận kết thúc lúc 20:00.
- Informations à vérifier — Aucune précision ajoutée

**5. Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên** · Principal

- Justification — Chuyên bánh canh ghẹ, cách 0,70 km; có khách khen nước dùng và hải sản.
- Plats vérifiés — Ú Nu Vip (càng ghẹ, tôm tít, chả mực)
- Réserves Terra — Một số khách phản ánh phục vụ chậm; có một phản ánh riêng về bàn bẩn.
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19:00 hay không.

**6. I Restaurant** · Principal

- Justification — Nhà hàng chuyên hải sản, cách 0,59 km, có thực đơn đa dạng và mở cửa theo khung giờ dự kiến.
- Plats vérifiés — Cua gạch sốt bơ tỏi · Nghêu hấp sả · Tôm hùm nướng bơ tỏi
- Réserves Terra — Hai khách phản ánh mực chưa làm sạch; các phản ánh khác nêu cá hồi chưa chín kỹ và trai còn sống. · Nhà hàng có nhạc sống, nhưng chưa rõ lịch diễn.
- Informations à vérifier — Aucune précision ajoutée

**7. Luong Son Cang Restaurant** · Principal

- Justification — Chuyên hải sản, cách 1,08 km, có nhiều món tôm và cua; một số khách khen cơm chiên và cháo hải sản.
- Plats vérifiés — Cơm Chiên Hải Sản · Mì Xào Hải Sản · Tôm thẻ nướng muối ớt
- Réserves Terra — Hai khách phản ánh hải sản không nóng; một người trong đó mô tả tôm hùm có mùi và vị khó chịu. · Có một cáo buộc riêng lẻ, chưa được xác minh, về ngộ độc ở trẻ em; một khách khác phản ánh có kiến trên bàn và quầy.
- Informations à vérifier — Chưa rõ nhà hàng có mở cửa lúc 19:00 hay không.


### C2 · Pizza

**Trio de tête A** — The Home Pizza Nha Trang · MaXi's · Bottega 26

**Trio de tête B** — The Home Pizza Nha Trang · MaXi's · Bottega 26

**Classement C**

**1. The Home Pizza Nha Trang** · Principal

- Justification — Chuyên lựa chọn pizza cho bữa tối hai người; khách khen pizza và cách phục vụ. Quán cách khoảng 0,8 km và có lịch mở cửa lúc 19:00.
- Plats vérifiés — Pizza Cá Hồi · Pizza Cà Tím · Pizza Hải Sản Phú Quốc · Pizza Phô Mai
- Réserves Terra — Một số khách phản ánh pizza chưa hợp khẩu vị; cũng có ý kiến thấy buổi biểu diễn hơi ồn.
- Informations à vérifier — Aucune précision ajoutée

**2. MaXi's** · Principal

- Justification — Có nhiều pizza trong thực đơn, không gian được khách khen ấm cúng; cách khoảng 1,2 km và có lịch mở cửa lúc 19:00.
- Plats vérifiés — Pizza Burrata · Pizza Pepperoni · Pizza Quattro Formaggi
- Réserves Terra — Một khách nhận xét pizza hơi mặn dù khen đế và phô mai.
- Informations à vérifier — Aucune précision ajoutée

**3. Bottega 26** · Principal

- Justification — Quán chuyên pizza và món Ý, cách chỉ khoảng 0,6 km, có lịch mở cửa lúc 19:00.
- Plats vérifiés — FOUR CHEESE · MARGHERITA
- Réserves Terra — Khách có phản hồi trái chiều về pizza, trong đó có ý kiến thấy nhiều dầu hoặc thiếu sốt. · Quán có nhạc sống nhưng chưa rõ lịch biểu diễn.
- Informations à vérifier — Aucune précision ajoutée

**4. Pinsa De Roma** · Principal

- Justification — Một lựa chọn gần, cách khoảng 0,5 km, chuyên pinsa; khách khen đế xốp và nhân đầy đặn.
- Plats vérifiés — PINSA MARGHERITA · PINSA NAPOLI
- Réserves Terra — Một số khách phản ánh chờ món lâu; một khách thấy phô mai trên Pinsa Napoli quá lỏng dù vẫn muốn gọi lại.
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19:00 không.

**5. K.HOUSE Restaurant** · Principal

- Justification — Có nhiều loại pizza trong thực đơn, gần biển và có lịch mở cửa lúc 19:00; khách cũng khen sự thân thiện của nhân viên.
- Plats vérifiés — Pizza Bò Bulgogi/Bulgogi Pizza · Pizza Hải sản/Seafood Pizza · Pizza Margherita/Маргарита Пицца · Pizza Xúc Xích Pepperoni/Pepperoni Pizza
- Réserves Terra — Một khách phản ánh có món bị nhầm hoặc không được mang ra và phải chờ lâu.
- Informations à vérifier — Aucune précision ajoutée

**6. Bếp Nhà Thu** · Principal

- Justification — Có pizza miếng trong thực đơn, cách khoảng 0,9 km; điểm đánh giá giữ lại là 4,97/5 từ 79 lượt.
- Plats vérifiés — Pizza miếng bò phô mai · Pizza miếng phô mai · Pizza miếng sốt phô mai
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19:00 không.

**7. Johnny Steak House 1** · Principal

- Justification — Rất gần, cách khoảng 0,14 km, và có nhiều pizza được ghi trong thực đơn dù trọng tâm quán là bít tết.
- Plats vérifiés — 4 Cheeses Pizza with Honey · Margherita Pizza · Signature Nha Trang Seafood Pizza
- Réserves Terra — Một số khách phản ánh phục vụ và độ chín bít tết chưa nhất quán.
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19:00 không.

**8. Barrique Nha Trang** · Alternative

- Justification — Phương án bổ sung cho pizza: bữa tối phong cách Âu với gnocchi trong thực đơn. Khách khen món Pháp và không gian thuận tiện trò chuyện; quán có lịch mở cửa lúc 19:00.
- Plats vérifiés — Homemade Gnocchi
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée

**9. TITO restaurant** · Alternative

- Justification — Phương án bổ sung cho pizza với các món mì Ý và không khí quán bar; cách khoảng 0,7 km và có lịch mở cửa lúc 19:00.
- Plats vérifiés — Crab Rosé Pasta · Rich Tomato Seafood Pasta · Seafood Pasta
- Réserves Terra — Một khách mua mang về phản ánh mì Ý cua không có cua. · Quán có nhạc sống nhưng chưa rõ lịch biểu diễn.
- Informations à vérifier — Aucune précision ajoutée


### C3 · Steak

**Trio de tête A** — MaXi's · Barrique Nha Trang · Norden Steakhouse

**Trio de tête B** — MaXi's · Barrique Nha Trang · Norden Steakhouse

**Classement C**

**1. MaXi's** · Principal

- Justification — Chuyên steak, có nhiều lựa chọn phần thịt; khách khen bít tết và không gian ấm cúng. Quán cách khoảng 1,2 km.
- Plats vérifiés — Porterhouse Steak · Ribeye Steak · Striploin Steak · T-Bone Steak · Tenderloin Steak
- Réserves Terra — Hai khách có phản ánh riêng về độ chín và lượng mỡ của T-bone.
- Informations à vérifier — Aucune précision ajoutée

**2. Barrique Nha Trang** · Principal

- Justification — Lựa chọn steak phong cách Pháp cho bữa tối hai người, cách khoảng 0,7 km. Khách khen ẩm thực chỉn chu và không gian thuận tiện trò chuyện.
- Plats vérifiés — Entrecôte "TEYS black" Angus Noir Mb4+ (Australia) · Faux filet "SATSUMA" Wagyu A5+ (Japan) · La Côte de Boeuf à l'os "STRANBROKE" Heritage Wagyu Mb4/5 (Australia)
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée

**3. Norden Steakhouse** · Principal

- Justification — Steakhouse chuyên bít tết, rất gần ở khoảng 0,4 km; khách khen thịt mềm và nhân viên hỗ trợ chọn món.
- Plats vérifiés — Picanha · MS2+ / portion
- Réserves Terra — Một số khách phản ánh thịt dai, nhiều gân hoặc mỡ, hay độ chín khác mong đợi. · Một khách phản ánh ngón tay người phục vụ chạm vào món mì khi mang ra.
- Informations à vérifier — Aucune précision ajoutée

**4. Nhà hàng Green Home** · Principal

- Justification — Có steak thăn ngoại trong thực đơn, cách khoảng 0,5 km; khách nhìn chung khen món ăn và không gian nhiều cây xanh.
- Plats vérifiés — PAN-SEARED HOKUBE STRIPLOIN STEAK
- Réserves Terra — Một khách phản ánh thịt bò dai; một khách khác kể nhân viên dùng tay xé rau cho vào súp.
- Informations à vérifier — Aucune précision ajoutée

**5. TITO restaurant** · Principal

- Justification — Có nhiều lựa chọn steak, cách khoảng 0,7 km; khách khen hương vị món ăn và phong cách bar.
- Plats vérifiés — Chop Steak · Chuck Flap Tail Steak · Ribeye Steak
- Réserves Terra — Một số khách phản ánh nóng hoặc bàn ghế không thoải mái. · Quán có nhạc sống; lịch biểu diễn chưa được xác nhận.
- Informations à vérifier — Lịch nhạc sống vào tối dự kiến.

**6. K.HOUSE Restaurant** · Principal

- Justification — Có beef steak trong thực đơn, kết hợp trải nghiệm gần biển và tầm nhìn được khách yêu thích; cách khoảng 1,6 km.
- Plats vérifiés — Beef Steak
- Réserves Terra — Có khách phản ánh vấn đề chế biến hoặc nhiệt độ đối với steak; một khách khác kể đơn bị sai hoặc thiếu và chờ lâu.
- Informations à vérifier — Aucune précision ajoutée

**7. Tiệm Phở Khói - Steamy Pho Restaurant** · Principal

- Justification — Quán phở có thêm hai lựa chọn steak bò, cách khoảng 0,7 km; khách khen phục vụ và không gian dễ chịu.
- Plats vérifiés — STEAK BÒ SỐT KEM NẮM · STEAK BÒ SỐT TIÊU ĐEN
- Réserves Terra — Một khách phản ánh quán bẩn và thùng rác dưới bàn đầy tràn.
- Informations à vérifier — Aucune précision ajoutée

**8. Shabu Ssam BBQ Restaurant** · Alternative

- Justification — Phương án bổ sung cho người thích thịt bò theo kiểu BBQ thay vì steak; thực đơn có combo bò cho hai người. Khách khen các set thịt và phục vụ chu đáo.
- Plats vérifiés — COMBO THỊT BÒ 2 NGƯỜI 2인용 소고기 세트 Beef Combo for 2 Persons Набор из говядины на 2 человека 双人牛肉套餐
- Réserves Terra — Một khách phản ánh có tóc trong ramen và không hài lòng với cách xử lý ban đầu.
- Informations à vérifier — Aucune précision ajoutée

**9. Goen Restaurant** · Alternative

- Justification — Phương án bổ sung kiểu Nhật–Hàn với hamburger steak; khách khen suất Hamburg đầy đặn và không gian riêng tư. Đây là lựa chọn khác với steak nguyên miếng.
- Plats vérifiés — Hamburger Steak
- Réserves Terra — Hai khách nhận xét xiên nướng mặn; một người cũng thấy xiên dai.
- Informations à vérifier — Aucune précision ajoutée

**10. Stockholm Bistro & Co-working \| Coworking Space in Nha Trang** · Alternative

- Justification — Phương án bổ sung phong cách châu Âu với sườn bò hầm cho người muốn món bò khác steak; cách khoảng 0,5 km.
- Plats vérifiés — Braised Beef Short Ribs
- Réserves Terra — Một số khách phản ánh chờ lâu hoặc món cùng bàn ra lệch nhau.
- Informations à vérifier — Aucune précision ajoutée


### C4 · Món Nhật

**Trio de tête A** — Goen Restaurant · Mai Hương Restaurant - Nha Trang · Shabu Ssam BBQ Restaurant

**Trio de tête B** — Goen Restaurant · Mai Hương Restaurant - Nha Trang · Shabu Ssam BBQ Restaurant

**Classement C**

**1. Goen Restaurant** · Principal

- Justification — Nhà hàng Nhật–Hàn gần bạn, có sashimi và sushi trong thực đơn; khách khen không gian sạch sẽ, riêng tư, hợp bữa tối hai người.
- Plats vérifiés — Sashimi cá hồi · Salmon Sushi Roll · Cold Udon
- Réserves Terra — Một số khách nhận xét xiên nướng mặn; một người còn thấy xiên dai.
- Informations à vérifier — Aucune précision ajoutée

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Nhà hàng hải sản có sashimi sốt wasabi và tôm tempura, là lựa chọn món Nhật thứ hai cho hai người.
- Plats vérifiés — SASHIMI SỐT WASABI · Shrimp Tempura
- Réserves Terra — Một khách không hài lòng với sashimi cá hồi; một khách khác thấy nhạc quá lớn. · Nhà hàng có nhạc sống, chưa rõ lịch diễn.
- Informations à vérifier — Aucune précision ajoutée

**3. Nhà hàng Green Home** · Alternative

- Justification — Phương án bổ sung gần bạn với cá sốt teriyaki trong thực đơn; khách cũng khen hải sản và không gian nhiều cây xanh.
- Plats vérifiés — Teriyaki Seabass · TERIYAKI PAN-SEARED TUNA
- Réserves Terra — Một khách chê cá ngừ khô, nhạt; một khách khác phản ánh nhân viên dùng tay xé rau cho vào súp.
- Informations à vérifier — Aucune précision ajoutée

**4. TITO restaurant** · Alternative

- Justification — Phương án bổ sung phong cách bar, có cá hồi tataki trong thực đơn, gợi liên hệ với cách chế biến Nhật.
- Plats vérifiés — Salmon Tataki Platter · Salmon Tataki Steak
- Réserves Terra — Một số khách phản ánh phòng nóng hoặc bàn ghế bất tiện. · Nhà hàng có nhạc sống, chưa rõ lịch diễn.
- Informations à vérifier — Aucune précision ajoutée

**5. K.HOUSE Restaurant** · Alternative

- Justification — Nếu muốn đổi sang món Hàn, thực đơn có súp kimchi và mì tương đen; khách khen sự đa dạng và vị trí gần biển.
- Plats vérifiés — Kimchi Soup · Korean black bean noodles
- Réserves Terra — Một khách báo đơn gọi bị sai hoặc thiếu và phải chờ lâu.
- Informations à vérifier — Aucune précision ajoutée

**6. Little Corner Restaurant** · Alternative

- Justification — Bistro bổ sung gần bạn, có cá chẽm và ức gà sốt teriyaki cho người thích hương vị này.
- Plats vérifiés — Cá chẽm sốt teriyaki · Ức gà sốt teriyaki
- Réserves Terra — Một khách báo vợ có triệu chứng tiêu hóa và sốt sau bữa cơm tôm; nguyên nhân chưa được xác minh. · Có nhiều phản ánh chờ món lâu và một số góp ý về vệ sinh không gian.
- Informations à vérifier — Aucune précision ajoutée

**7. MaXi's** · Alternative

- Justification — Phương án đổi sang món Ý và món Âu, với bít tết và mì Ý; khách khen phục vụ chu đáo và không gian ấm cúng.
- Plats vérifiés — Ribeye Steak · Spaghetti Bolognese
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée

**8. Bếp Nhà Thu** · Alternative

- Justification — Phương án đổi vị sang cơm trộn Hàn Quốc, được ghi trong thực đơn.
- Plats vérifiés — COM TRON HAN QUOC
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Chưa rõ nhà hàng có mở cửa lúc 19:00 ngày hẹn hay không.


### C5 · Món chay

**Trio de tête A** — Hủ Tiếu Khô Chay · Mắm Restaurant - Hidden Vietnamese Flavors · Bánh mì Út Thương

**Trio de tête B** — Hủ Tiếu Khô Chay · Mắm Restaurant - Hidden Vietnamese Flavors · Bánh mì Út Thương

**Classement C**

**1. Hủ Tiếu Khô Chay** · Principal

- Justification — Chuyên món chay, cách 0,44 km và được đánh giá 4,95/5 từ 37 lượt đánh giá được lưu giữ.
- Plats vérifiés — Hủ tiếu khô chay · Hamburger chay
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Chưa rõ chỗ ngồi tại quán cho hai người.

**2. Kerala Palace Authentic Indian Restaurant** · Principal

- Justification — Thực đơn Ấn Độ có nhiều món rau; khách đánh giá ghi nhận lựa chọn phù hợp cho người ăn chay. Quán cách 0,32 km.
- Plats vérifiés — Veg Korma · Veg Samoosa · Veg Vindaloo
- Réserves Terra — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Aucune précision ajoutée

**3. Mắm Restaurant - Hidden Vietnamese Flavors** · Principal

- Justification — Có món mì xào chay rau nấm cho bữa tối kiểu Việt, cách 0,56 km.
- Plats vérifiés — Mì xào chay rau nấm
- Réserves Terra — Một số khách phản ánh chờ món lâu hoặc bị sót món.
- Informations à vérifier — Aucune précision ajoutée

**4. Bottega 26** · Principal

- Justification — Có món cannelloni chay cho bữa tối kiểu Ý, cách 0,57 km.
- Plats vérifiés — VEGETARIAN CANNELLONI
- Réserves Terra — Quán có nhạc sống, nhưng chưa rõ lịch biểu diễn. · Một số khách chê món mì thiếu hương vị; một khách khác phản ánh chờ món lâu.
- Informations à vérifier — Aucune précision ajoutée

**5. Bánh mì Út Thương** · Principal

- Justification — Có bánh mì chay nhân đậu phụ hoặc trứng phô mai, cách 0,53 km.
- Plats vérifiés — Tofu Vegetarian · Fried Egg Cheese Vegetarian
- Réserves Terra — Lựa chọn trứng phô mai không phù hợp nếu bạn kiêng trứng hoặc sữa.
- Informations à vérifier — Chưa rõ chỗ ngồi tại quán cho hai người.


### C6 · Sans catégorie précise

**Trio de tête A** — Barrique Nha Trang · Kerala Palace Authentic Indian Restaurant · Cơm Gà Xối Mắm B-Food

**Trio de tête B** — Kerala Palace Authentic Indian Restaurant · Barrique Nha Trang · Shabu Ssam BBQ Restaurant

**Classement C**

**1. Kerala Palace Authentic Indian Restaurant** · Principal

- Justification — Bữa tối kiểu Ấn cho hai người, rất gần và có thực đơn đa dạng; khách khen gia vị và sự hỗ trợ của nhân viên.
- Plats vérifiés — Butter Chicken · Masala Dosa · Tandoori Chicken
- Réserves Terra — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Aucune précision ajoutée

**2. Barrique Nha Trang** · Principal

- Justification — Lựa chọn ẩm thực Pháp gần bạn; khách khen món ăn chỉn chu và không gian thuận tiện trò chuyện.
- Plats vérifiés — "Vol au Vent" d'Escargots de Bourgogne et Girolles à la crème de Morbier · Daube de boeuf Angus braisée "Bourguignonne" et écrasé de Pommes de terre · Tartare de filet de boeuf Angus et Coeurs d'Artichauts à la Romaine
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée

**3. Goen Restaurant** · Principal

- Justification — Bữa tối Nhật–Hàn với không gian được khách nhận xét sạch sẽ, riêng tư và phù hợp cho đôi lứa.
- Plats vérifiés — Hamburger Steak · Salmon Sushi Roll · Sashimi cá hồi
- Réserves Terra — Một số khách nhận xét món hơi mặn; riêng xiên nướng có hai phản hồi như vậy.
- Informations à vérifier — Aucune précision ajoutée

**4. MaXi's** · Principal

- Justification — Nhà hàng Âu chuyên pizza và bít tết; khách khen phục vụ chu đáo và không gian ấm cúng.
- Plats vérifiés — Lasagne Classic · Pizza Pepperoni · Ribeye Steak
- Réserves Terra — Một khách nhận xét pizza hơi mặn.
- Informations à vérifier — Aucune précision ajoutée

**5. NHÀ HÀNG CẢM [person redacted]** · Principal

- Justification — Lựa chọn món Việt và hải sản rất gần, có điểm đánh giá giữ lại cao từ 150 lượt.
- Plats vérifiés — Bún chả Hà Nội · Mì Quảng hải sản · Sò điệp nướng phô mai
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée

**6. HỦ TIẾU CHÂU LINH** · Principal

- Justification — Quán ăn đường phố có hủ tiếu và các món ăn tối đơn giản; điểm đánh giá giữ lại cao nhưng dựa trên 10 lượt.
- Plats vérifiés — BÒ NÉ · Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu nước
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée

**7. Bún Riêu Cô [person redacted]** · Principal

- Justification — Một lựa chọn bún riêu cho hai người, với điểm đánh giá giữ lại cao từ 13 lượt.
- Plats vérifiés — Bún riêu cua
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Chưa rõ quán có mở cửa vào giờ dự kiến hay không.

**8. Norden Steakhouse** · Alternative

- Justification — Phương án bổ sung cho bữa tối: nhà hàng chuyên bít tết gần bạn, được khách khen phục vụ thân thiện.
- Plats vérifiés — Beef Tartare / Tartare bò kiểu cổ điển · Grilled Octopus · Picanha · MS2+ / portion
- Réserves Terra — Một khách phản ánh ngón tay người phục vụ chạm vào món ăn khi mang ra; các phản ánh khác ghi nhận độ mềm và độ chín của thịt không đồng đều.
- Informations à vérifier — Aucune précision ajoutée

**9. Stockholm Bistro & Co-working \| Coworking Space in Nha Trang** · Alternative

- Justification — Phương án bổ sung mang phong cách Âu–Scandinavi, kết hợp nhà hàng và không gian làm việc chung gần bạn.
- Plats vérifiés — Beef Stroganoff Baked Potato · Braised Beef Short Ribs · Swedish Salmon Gratin
- Réserves Terra — Một số khách phản ánh phải chờ lâu hoặc món cùng bàn ra lệch nhau.
- Informations à vérifier — Aucune précision ajoutée

**10. Mai Hương Restaurant - Nha Trang** · Alternative

- Justification — Phương án bổ sung thiên về hải sản; khách khen nhiều món tươi ngon và nhân viên hỗ trợ chọn món.
- Plats vérifiés — Cơm Chiên Hải Sản · LẨU THÁI HẢI SẢN · MỰC TƯƠI CHIÊN GIÒN
- Réserves Terra — Một khách phản ánh thịt cừu còn sống; một khách khác thấy nhạc quá lớn. · Nhà hàng có nhạc sống, nhưng chưa rõ lịch biểu diễn.
- Informations à vérifier — Aucune précision ajoutée


### C7 · Multicritère

**Trio de tête A** — Nhà hàng Green Home · Mai Hương Restaurant - Nha Trang · MaXi's

**Trio de tête B** — Mai Hương Restaurant - Nha Trang · Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên · I Restaurant

**Classement C**

**1. Nhà hàng Green Home** · Principal

- Justification — Gần nhất trong các lựa chọn hàng đầu, có món hải sản; khách khen cá và hải sản tươi, không gian ấm cúng và khu vực máy lạnh.
- Plats vérifiés — GRILLED PRAWNS · SEAFOOD SPRING ROLLS
- Réserves Terra — Một khách thích không gian nhưng thấy nhạc chưa hợp với bữa ăn thư giãn.
- Informations à vérifier — yên tĩnh · Độ yên tĩnh lúc 19:00 · Chỗ cho 6 người vào thời điểm dùng bữa
- Réserves préservées par le serveur — Đánh giá HOME Reviews · Một khách cho rằng lựa chọn nhạc chưa phù hợp không gian thư giãn, dù vẫn thích không gian và chấm tổng thể 5 sao.

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Chuyên hải sản; khách khen hải sản tươi và không gian phù hợp gia đình. Nhà hàng từng được ghi nhận phục vụ nhóm.
- Plats vérifiés — LẨU GHẸ · MỰC TƯƠI CHIÊN GIÒN
- Réserves Terra — Nhà hàng có nhạc sống nhưng chưa rõ lịch biểu diễn; một khách phản ánh nhạc quá lớn.
- Informations à vérifier — yên tĩnh · bữa ăn gia đình · máy lạnh · Máy lạnh · Chỗ cho 6 người vào thời điểm dùng bữa
- Réserves préservées par le serveur — Địa điểm có thông tin về nhạc sống. Cần xác nhận lịch biểu diễn. · Đánh giá HOME Reviews · Một khách cho rằng âm lượng nhạc quá lớn làm giảm rõ rệt chất lượng bữa ăn.

**3. I Restaurant** · Principal

- Justification — Nhà hàng chuyên hải sản gần bạn, từng phục vụ nhóm; một khách khen hàu tươi và một khách ghi nhận không gian yên tĩnh khi tổ chức sinh nhật.
- Plats vérifiés — Cua gạch sốt bơ tỏi · Nghêu hấp sả
- Réserves Terra — Nhà hàng có nhạc sống nhưng chưa rõ lịch biểu diễn; một số khách phản ánh chờ lâu hoặc yêu cầu chưa được theo dõi. · Hai khách riêng biệt phản ánh mực chưa làm sạch; cũng có phản ánh về cá hồi chưa chín kỹ và trai còn sống, cần kiểm tra thêm.
- Informations à vérifier — máy lạnh · Máy lạnh · Chỗ cho 6 người vào thời điểm dùng bữa
- Réserves préservées par le serveur — Địa điểm có thông tin về nhạc sống. Cần xác nhận lịch biểu diễn. · Đánh giá HOME Reviews · Có những phản ánh riêng biệt về chờ lâu và thiếu theo dõi yêu cầu: khó lấy thực đơn, thanh toán; yêu cầu muối không được đáp ứng; một gia đình chờ kéo dài dù đã xin chuyển sang mang về.

**4. MaXi's** · Principal

- Justification — Phù hợp nếu gia đình muốn kết hợp món hải sản với món Âu; khách ghi nhận không gian yên tĩnh và máy lạnh dễ chịu.
- Plats vérifiés — Seafood Fried Rice · Stir-fried Egg Noodles with Seafood
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — Độ tươi của hải sản · Chỗ cho 6 người vào thời điểm dùng bữa

**5. Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên** · Principal

- Justification — Chuyên bánh canh ghẹ và có món hải sản; một gia đình đánh giá tích cực phòng máy lạnh khi ăn tối.
- Plats vérifiés — Ú Nu Vip (càng ghẹ, tôm tít, chả mực)
- Réserves Terra — Có khách phản ánh nóng khi điều hòa không bật và cảm giác ngột ngạt; một phản ánh riêng về bàn bẩn cần được kiểm tra. · Một số khách phản ánh phục vụ chậm.
- Informations à vérifier — yên tĩnh · bữa ăn gia đình · máy lạnh · Giờ mở cửa lúc 19:00 · Độ yên tĩnh · Độ tươi của hải sản · Chỗ cho 6 người vào thời điểm dùng bữa
- Réserves préservées par le serveur — Đánh giá HOME Reviews · Khách phản ánh nóng khi điều hòa không bật và cảm giác ngột ngạt. Một phản ánh riêng về bàn còn bẩn đáng được kiểm tra dù chưa đủ căn cứ xác định mức độ lặp lại.

**6. NHÀ HÀNG CẢM [person redacted]** · Principal

- Justification — Gần bạn, có chuyên mục hải sản cùng nhiều món để gia đình lựa chọn; điểm đánh giá tổng thể cao.
- Plats vérifiés — Mì xào hải sản · Sò điệp nướng phô mai
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — yên tĩnh · bữa ăn gia đình · máy lạnh · Độ tươi của hải sản · Độ yên tĩnh · Mức độ phù hợp với gia đình · Máy lạnh · Chỗ cho 6 người vào thời điểm dùng bữa

**7. Bánh Canh [person redacted] - Mai Xuân Thưởng** · Principal

- Justification — Chuyên bánh canh cua, có các món cua và tôm tít; từng được ghi nhận phục vụ nhóm.
- Plats vérifiés — Bánh canh cua + mực · Bánh canh cua + tôm tít
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — yên tĩnh · bữa ăn gia đình · máy lạnh · Độ tươi của hải sản · Độ yên tĩnh · Mức độ phù hợp với gia đình · Máy lạnh · Chỗ cho 6 người vào thời điểm dùng bữa

**8. Phở Hát Giang** · Alternative

- Justification — Phương án bổ sung cho bữa ăn gia đình: quán phở từng được ghi nhận phục vụ nhóm, thay đổi trải nghiệm so với các nhà hàng hải sản.
- Plats vérifiés — Aucun plat proposé
- Réserves Terra — Aucune réserve formulée
- Informations à vérifier — yên tĩnh · máy lạnh · Độ yên tĩnh · Máy lạnh · Chỗ cho 6 người vào thời điểm dùng bữa
- Critères non satisfaits — Không có món hải sản được ghi nhận trong thực đơn được cung cấp.

## Validation et publication

Les sept requêtes de C ont été envoyées une fois chacune. Les données A et B sont reprises de l’archive. La route de qualification isolée a été rétablie en HTTP 410 et les versions de production ont été vérifiées. La campagne est techniquement valide, avec une réserve de pertinence sur le choix du plat de MaXi’s en alternative japonaise et une réserve de présentation sur les observations reformulées qui peuvent apparaître deux fois.

[Résultats détaillés A/B/C](campagne-terra-medium-abc.json)
