# Helpeat — Light V12 V14, campagne Terra Medium

**B réduit de 29,22 % le coût estimé et retrouve le même trio de tête, dans le même ordre, dans cinq recherches sur sept.** Le temps moyen de réponse reste proche de 19,3 secondes pour les deux configurations. Le cas multicritère et les alternatives japonaises montrent que le gain de coût s’accompagne parfois d’une perte de choix pertinents.

## Protocole

Sept recherches rejouées sur le même instantané V14 de Nha Trang, avec dîner à 19 h et contrôle de son empreinte SHA-256. Dans les deux configurations, la présélection utilise les preuves par catégorie, spécialité et menu, avec les mêmes corrections Steak et Món chay. Les requêtes utilisent GPT-6.1 Terra Medium, le format compact, les mêmes instructions et le même contrat de réponse. La liste des identifiants recevables varie avec les candidats.

A transmet au plus vingt candidats. B dimensionne la liste selon les correspondances pertinentes. Les menus normalisés sont complets dans les deux cas. Les 14 appels ont été exécutés par paires avec alternance de l’ordre d’envoi. Chaque mesure correspond à une seule réponse. L’exécution par paires et la variabilité du modèle limitent les conclusions de latence.

## Mesures par appel

| Appel | Recherche | Candidats | Entrée | Sortie | Raisonnement¹ | Coût estimé | Temps IA | Temps total |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| A1 | Hải sản | 20 | 14 761 | 1 164 | 386 | 0,0242705 USD | 17,568 s | 17,916 s |
| B1 | Hải sản | 12 | 7 378 | 1 419 | 516 | 0,01631675 USD | 19,876 s | 20,191 s |
| A2 | Pizza | 20 | 14 573 | 1 429 | 555 | 0,0253605 USD | 22,308 s | 22,45 s |
| B2 | Pizza | 10 | 8 352 | 1 404 | 600 | 0,01745925 USD | 21,056 s | 21,198 s |
| A3 | Steak | 20 | 17 450 | 1 261 | 463 | 0,02811675 USD | 17,384 s | 17,502 s |
| B3 | Steak | 15 | 14 019 | 1 366 | 516 | 0,024353 USD | 21,222 s | 21,342 s |
| A4 | Món Nhật | 20 | 13 333 | 1 034 | 297 | 0,0218355 USD | 13,993 s | 14,129 s |
| B4 | Món Nhật | 10 | 7 490 | 1 323 | 460 | 0,01597675 USD | 17,15 s | 17,297 s |
| A5 | Món chay | 20 | 17 204 | 1 553 | 643 | 0,02926925 USD | 22,355 s | 22,691 s |
| B5 | Món chay | 10 | 9 788 | 1 687 | 774 | 0,02066925 USD | 22,868 s | 23,198 s |
| A6 | Sans catégorie précise | 20 | 12 492 | 1 247 | 443 | 0,02184925 USD | 16,579 s | 16,694 s |
| B6 | Sans catégorie précise | 10 | 7 859 | 1 006 | 220 | 0,014853 USD | 12,473 s | 12,59 s |
| A7 | Multicritère | 20 | 15 890 | 1 725 | 712 | 0,02848675 USD | 23,406 s | 23,66 s |
| B7 | Multicritère | 12 | 7 488 | 1 570 | 513 | 0,01720925 USD | 19,204 s | 19,327 s |

¹ Les tokens de raisonnement sont compris dans la sortie. Le temps IA est mesuré sur l’échange OpenAI complet. Le temps total couvre l’appel depuis le client de test jusqu’à la réponse de la fonction, réseau compris. Le JSON distingue aussi le temps serveur et la préparation locale des requêtes figées.

Les coûts utilisent les tokens mesurés, avec les tarifs standard des entrées, sorties et écritures de cache. Les 14 reçus indiquent zéro token relu en cache. Le montant facturé par appel reste indisponible. [Tarifs de GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

| Total ou moyenne sur sept appels | A · 20 maximum | B · adaptative |
|---|---:|---:|
| Candidats | 140 | 79 |
| Tokens entrants | 105 703 | 62 374 |
| Tokens sortants | 9 413 | 9 775 |
| Tokens de raisonnement | 3 499 | 3 599 |
| Coût total estimé | 0,1791885 USD | 0,12683725 USD |
| Temps IA moyen | 19,085 s | 19,121 s |
| Temps total moyen | 19,292 s | 19,306 s |
| Références de plats vérifiées | 154 | 163 |

**Coût estimé de la campagne** 0,30602575 USD. L’entrée de B est inférieure de 40,99 %. Les 14 réponses sont valides et contiennent chacune dix établissements distincts. Les 317 références de plats se résolvent dans le menu normalisé du restaurant choisi. La vérification établit la présence au catalogue à l’instantané.

## Pertinence et limites

| Recherche | Établissements communs sur 10 | Chevauchement du trio de tête | Lecture qualitative |
|---|---:|---:|---|
| Hải sản | 6 | 3 | Même trio de tête dans le même ordre. B propose ensuite davantage d’adresses spécialisées, dont I Restaurant, Luong Son Cang et deux adresses de bánh canh aux fruits de mer. A propose aussi des cartes plus généralistes. Les deux configurations présentent les remarques sur la qualité des plats et le bruit comme des observations. |
| Pizza | 8 | 3 | Les sept choix principaux sont identiques, dans le même ordre. B propose notamment un hủ tiếu et un bún riêu en alternatives là où A propose un restaurant indien et un restaurant japonais–coréen. Les deux versions identifient les remarques sur le sel chez MaXi’s et le délai de service chez Bottega. |
| Steak | 8 | 3 | Même trio de tête et mêmes sept restaurants principaux. A et B sélectionnent des steaks et morceaux de bœuf documentés. Les deux signalent les remarques sur la cuisson et le gras chez MaXi’s. Les restaurants de phở ou de sandwich écartés lors du contrôle culinaire sont absents des choix principaux. |
| Món Nhật | 6 | 3 | Goen et Mai Hương sont les deux choix principaux, dans le même ordre. Shabu Ssam reste la première alternative grâce à une expérience de grillades coréennes pour deux. Les huit alternatives de B précisent que la cuisine japonaise reste à confirmer. A a gardé Green Home et son Teriyaki Seabass, une alternative plus proche de la demande que plusieurs choix de B. En fin de liste, B propose Mì Hoành Thánh Phúc Ký à 11,2 km, avec menu et horaires inconnus. Cette dernière proposition apporte peu à une demande japonaise. |
| Món chay | 10 | 3 | Même classement des quatre choix principaux et mêmes six alternatives, avec un ordre qui varie. Kerala Palace est la seule alternative à recevoir des suggestions précises. Les libellés Veg Korma et Veg Samoosa sont présents dans les deux réponses, et A ajoute Veg Chettinadu. Le menu publie ces libellés et la fiche mentionne des options végétariennes. Leur présence parmi les alternatives révèle que la présélection ne traite pas encore le préfixe anglais Veg comme une preuve culinaire. Les cinq autres alternatives par version restent sans plat proposé. Les deux versions évitent de suggérer de la viande dans ce scénario et demandent de vérifier les ingrédients quand c’est pertinent. |
| Sans catégorie précise | 5 | 2 | A et B retiennent cinq établissements en commun. Les deux classent Barrique et Kerala dans le trio de tête, en inversant leur ordre. A place Cơm Gà Xối Mắm troisième et B préfère Shabu Ssam pour son menu pour deux. A couvre également pizza et cuisine végétarienne parmi les choix principaux. B donne davantage de places aux adresses vietnamiennes. |
| Multicritère | 8 | 1 | Seulement un restaurant commun dans les trois premiers. A classe Green Home premier et MaXi’s troisième. Les rapports documentent des espaces climatisés chez Green Home et le confort de la climatisation chez MaXi’s. Tous deux sortent de la liste adaptative. B privilégie la spécialisation fruits de mer. Il signale le bruit chez Mai Hương, la climatisation parfois éteinte chez Bánh Canh Miền Biển et des réserves sur la préparation de fruits de mer chez I Restaurant. B omet cependant la musique live renseignée pour I Restaurant alors que le calme est demandé. A l’avait signalée. La capacité réelle pour six convives reste à vérifier. |

La variante B passe la validation technique des candidats, du classement et des références de menus. Elle conserve les meilleures réponses sur les demandes ciblées de cette campagne. La réponse multicritère et certaines alternatives, particulièrement lorsqu’aucun menu précis ne les étaye, laissent une réserve sur l’équivalence qualitative.

## Classements et réponses complètes

Les justifications et réserves sont issues des réponses Terra en vietnamien. Les masquages de confidentialité du moteur peuvent apparaître dans certains noms ou textes. Les plats proviennent des références du modèle, résolues dans les menus figés.

### Hải sản

<details>
<summary>A1 · 20 candidats · 7 principaux + 3 alternatives</summary>

**1. NHÀ HÀNG CẢM [person redacted]** · Principal

- Justification — Chuyên hải sản và món Việt, thực đơn đa dạng; chỉ cách khoảng 0,4 km và mở cửa lúc 19h.
- Plats vérifiés — Mực chiên giòn · Sò điệp nướng phô mai · Tôm sốt bơ tỏi
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Nhà hàng hải sản có nhiều lựa chọn cho bữa tối; khách thường khen hải sản tươi và phục vụ thân thiện.
- Plats vérifiés — Cơm Chiên Hải Sản · LẨU THÁI HẢI SẢN · MỰC TƯƠI CHIÊN GIÒN · SALMON WITH PASSION FRUIT SAUCE
- Réserves — Có phản hồi không hài lòng về một số món hải sản.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Nhà hàng hải sản JJ Seafood** · Principal

- Justification — Chuyên hải sản, có nhiều cách chế biến cá, mực, ốc và sò; cách khoảng 0,5 km.
- Plats vérifiés — Mực cơm chiên giòn · Sò điệp nướng mỡ hành · Tôm sú nướng muối ớt xanh
- Réserves — Một số khách phản ánh món chưa vừa ý; có người cũng thấy quán nóng, nhạc lớn hoặc ám mùi khói.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Nhà hàng Green Home** · Principal

- Justification — Có nhiều món cá và hải sản theo phong cách Việt lẫn phương Tây; khách khen hải sản tươi và không gian nhiều cây xanh.
- Plats vérifiés — CRISPY FRIED CALAMARI · GRILLED PRAWNS · SPICY THAI SEAFOOD SOUP
- Réserves — Một khách chê tôm hùm dai; một khách khác phản ánh nhân viên dùng tay xé rau cho vào súp.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Shabu Ssam BBQ Restaurant** · Principal

- Justification — Lựa chọn nướng với các set kết hợp thịt và hải sản; khách khen nguyên liệu tươi và nhân viên chu đáo.
- Plats vérifiés — COMBO HEO & HẢI SẢN ĐẶC BIỆT · COMBO THỊT BÒ & HẢI SẢN ĐẶC BIỆT 특선 소고기 & 해산물 세트 Special Beef & Seafood Combo Специальный набор из говядины и морепродуктов 特选牛肉海鲜拼盘
- Réserves — Một khách phản ánh có tóc trong mì ramen; đây là phản ánh riêng lẻ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Goen Restaurant** · Principal

- Justification — Món Nhật–Hàn với nhiều lựa chọn hải sản, không gian được khách nhận xét sạch sẽ và riêng tư, phù hợp bữa ăn hai người.
- Plats vérifiés — Garlic Prawns · Grilled Prawns with Rich Bisque Sauc · Sashimi cá hồi
- Réserves — Một khách không khuyên gọi sashimi hải sản thập cẩm; có khách thấy xiên nướng mặn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Kerala Palace Authentic Indian Restaurant** · Principal

- Justification — Đổi vị với hải sản kiểu Ấn; quán ở gần và được khen về gia vị lẫn sự hỗ trợ chọn món.
- Plats vérifiés — Alappey Fish Curry · Mushroom Prawn Curry · Prawn Pepper Masala
- Réserves — Một khách cho biết có thể phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Cơm Gà Xối Mắm B-Food** · Alternative

- Justification — Phương án bổ sung nếu muốn đổi sang cơm gà; gần và mở cửa lúc 19h.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà · Cơm gà xé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. HỦ TIẾU CHÂU LINH** · Alternative

- Justification — Phương án bổ sung cho bữa tối bình dân kiểu hủ tiếu, mở cửa lúc 19h.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu 2 tô Xương · SỦI CẢO CHIÊN
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Bếp Nhà Thu** · Alternative

- Justification — Phương án bổ sung với thực đơn đa dạng, từ bún đến mì Ý, cách chưa đến 1 km.
- Plats vérifiés — Bún thịt nướng · MÌ Ý SPAGHETTI SỐT BÒ BẰM
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19h vào ngày dùng bữa hay không.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

<details>
<summary>B1 · 12 candidats · 7 principaux + 3 alternatives</summary>

**1. NHÀ HÀNG CẢM [person redacted]** · Principal

- Justification — Chuyên hải sản, thực đơn đa dạng và chỉ cách 0,41 km; điểm đánh giá lưu giữ 4,95/5.
- Plats vérifiés — Mì xào hải sản · Mực chiên giòn · Sò điệp nướng phô mai · Tôm sốt bơ tỏi
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Nhà hàng hải sản cách 1,23 km, có nhiều món để hai người lựa chọn; hải sản tươi được khách khen.
- Plats vérifiés — LẨU THÁI HẢI SẢN · Mì Xào Hải Sản · MIẾN XÀO GHẸ · Shrimp Tempura
- Réserves — Có phản hồi không hài lòng về một số món hải sản; một khách thấy nhạc quá lớn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Nhà hàng hải sản JJ Seafood** · Principal

- Justification — Chuyên hải sản, có nhiều món mực, ốc và sò; cách 0,53 km.
- Plats vérifiés — Mực cơm chiên giòn · Ốc hương hấp sả · Sò điệp nướng mỡ hành · Tôm sú nướng muối ớt xanh
- Réserves — Một số khách phản ánh nóng, nhạc lớn hoặc khói; cũng có phản ánh về việc nhắc viết đánh giá.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Bánh Canh [person redacted] - Mai Xuân Thưởng** · Principal

- Justification — Lựa chọn bánh canh cua cho bữa tối gọn nhẹ; có nhiều phiên bản trong thực đơn.
- Plats vérifiés — Bánh canh cua + mực · Bánh canh cua + tôm tít · Bánh canh cua đặc biệt
- Réserves — Cách 4,28 km và khung giờ được ghi nhận kết thúc lúc 20:00. · Điểm 4,62/5 dựa trên 26 đánh giá lưu giữ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. I Restaurant** · Principal

- Justification — Nhà hàng chuyên hải sản cách 0,59 km, có các món cua, nghêu và tôm hùm.
- Plats vérifiés — Cua gạch sốt bơ tỏi · Nghêu hấp sả · Ốc hương sốt bơ tỏi · Tôm hùm nướng bơ tỏi
- Réserves — Hai khách riêng biệt phản ánh mực chưa làm sạch; có phản ánh khác về cá hồi chưa chín kỹ và trai còn sống. Những thông tin này cần được xác minh.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên** · Principal

- Justification — Một lựa chọn thiên về bánh canh hải sản, cách 0,70 km; có khách khen nước dùng và hải sản.
- Plats vérifiés — Chả Mực · Ú Nu Vip (càng ghẹ, tôm tít, chả mực)
- Réserves — Một số khách phản ánh phục vụ chậm; trải nghiệm món ăn cũng không đồng đều.
- Informations à vérifier — Chưa xác nhận giờ mở cửa lúc 19:00.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Luong Son Cang Restaurant** · Principal

- Justification — Nhà hàng hải sản cách 1,08 km, có nhiều món cua và tôm cho bữa tối.
- Plats vérifiés — Cháo Hải Sản · Cua xanh [person redacted] hấp gừng · Mì Xào Hải Sản · Tôm thẻ sốt bơ tỏi
- Réserves — Có khách phản ánh hải sản không nóng; một cáo buộc riêng lẻ về ngộ độc ở trẻ em chưa được xác minh. · Một khách phản ánh có kiến trên bàn và quầy thanh toán.
- Informations à vérifier — Chưa xác nhận giờ mở cửa lúc 19:00.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Cơm Gà Xối Mắm B-Food** · Alternative

- Justification — Phương án bổ sung nếu hai người muốn đổi sang cơm gà; quán cách 0,51 km.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà · Cơm gà xé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có món hải sản được xác nhận trong thực đơn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. HỦ TIẾU CHÂU LINH** · Alternative

- Justification — Phương án bổ sung cho bữa hủ tiếu, cách 1,15 km và có khung giờ trùng bữa tối.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu 2 tô Xương · Sủi cảo
- Réserves — Điểm 5/5 dựa trên 10 đánh giá lưu giữ.
- Informations à vérifier — Chưa có món hải sản được xác nhận trong thực đơn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Bếp Nhà Thu** · Alternative

- Justification — Phương án bổ sung nếu muốn đổi vị với bún hoặc cơm, cách 0,93 km.
- Plats vérifiés — Bún mắm nêm · Bún thịt nướng · cơm tấm
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có món hải sản được xác nhận trong thực đơn. · Chưa xác nhận giờ mở cửa lúc 19:00.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>


### Pizza

<details>
<summary>A2 · 20 candidats · 7 principaux + 3 alternatives</summary>

**1. The Home Pizza Nha Trang** · Principal

- Justification — Chuyên về pizza với nhiều lựa chọn; khách khen hương vị và phục vụ chu đáo. Cách khoảng 0,8 km và có lịch mở cửa vào giờ ăn tối.
- Plats vérifiés — Pizza Cá Hồi · Pizza Cà Tím · Pizza Hải Sản Phú Quốc · Pizza Phô Mai
- Réserves — Một số khách thấy chương trình biểu diễn hơi ồn; khẩu vị pizza có ý kiến trái chiều.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. MaXi's** · Principal

- Justification — Có nhiều loại pizza, không gian được khen ấm cúng và phục vụ chu đáo; cách khoảng 1,2 km và mở cửa theo lịch.
- Plats vérifiés — Pizza Burrata · Pizza Napoli · Pizza Pepperoni · Pizza Quattro Formaggi
- Réserves — Một khách nhận xét pizza hơi mặn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Bottega 26** · Principal

- Justification — Nhà hàng Ý có pizza, cách chỉ khoảng 0,6 km và mở cửa theo lịch; không gian được nhận xét ấm cúng.
- Plats vérifiés — MARGHERITA
- Réserves — Có phản hồi pizza nhiều dầu hoặc ít sốt; một khách phản ánh chờ món lâu.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Pinsa De Roma** · Principal

- Justification — Lựa chọn gần, cách khoảng 0,5 km, với pinsa kiểu Ý; khách khen đế xốp và nhân đầy đặn.
- Plats vérifiés — PINSA MARGHERITA · PINSA NAPOLI
- Réserves — Một số khách phản ánh chờ mì lâu.
- Informations à vérifier — Chưa xác nhận giờ mở cửa vào thời điểm dùng bữa.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. K.HOUSE Restaurant** · Principal

- Justification — Có nhiều pizza trong thực đơn, thích hợp nếu hai bạn muốn thêm lựa chọn món Hàn; mở cửa theo lịch và cách khoảng 1,6 km.
- Plats vérifiés — Pizza Bò Bulgogi/Bulgogi Pizza · Pizza Hải sản/Seafood Pizza · Pizza Margherita/Маргарита Пицца · Pizza Xúc Xích Pepperoni/Pepperoni Pizza
- Réserves — Một khách phản ánh nhầm hoặc thiếu món và chờ lâu.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Bếp Nhà Thu** · Principal

- Justification — Có pizza miếng trong thực đơn, thuận tiện nếu hai bạn muốn dùng phần nhỏ; cách khoảng 0,9 km và có điểm đánh giá cao.
- Plats vérifiés — Pizza miếng bò phô mai · Pizza miếng phô mai · Pizza miếng sốt phô mai
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa xác nhận giờ mở cửa vào thời điểm dùng bữa.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Johnny Steak House 1** · Principal

- Justification — Rất gần, cách khoảng 0,1 km, có nhiều pizza bên cạnh các món bít tết.
- Plats vérifiés — 4 Cheeses Pizza with Honey · Groud Beef and Cheese Chicago style Pizza · Johnny Meat-lover and Milano Salami Pizza · Margherita Pizza · Signature Nha Trang Seafood Pizza
- Réserves — Một số khách phản ánh phục vụ chưa chu đáo; các góp ý về độ chín chủ yếu liên quan bít tết.
- Informations à vérifier — Chưa xác nhận giờ mở cửa vào thời điểm dùng bữa.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Barrique Nha Trang** · Alternative

- Justification — Phương án thay đổi sang bữa tối kiểu Pháp, với không gian được khen ấm cúng, thuận tiện trò chuyện; mở cửa theo lịch và cách khoảng 0,7 km.
- Plats vérifiés — "Vol au Vent" d'Escargots de Bourgogne et Girolles à la crème de Morbier · Daube de boeuf Angus braisée "Bourguignonne" et écrasé de Pommes de terre · Tartare de filet de boeuf Angus et Coeurs d'Artichauts à la Romaine
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa xác nhận có pizza.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Kerala Palace Authentic Indian Restaurant** · Alternative

- Justification — Phương án bổ sung cho hai bạn muốn đổi sang món Ấn; cách khoảng 0,3 km, mở cửa theo lịch và được khen về gia vị lẫn phục vụ.
- Plats vérifiés — Butter Chicken · Garlic Naan · Masala Dosa
- Réserves — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Chưa xác nhận có pizza.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Goen Restaurant** · Alternative

- Justification — Phương án đổi vị Nhật–Hàn, cách khoảng 0,6 km và mở cửa theo lịch; khách khen không gian sạch sẽ, riêng tư.
- Plats vérifiés — Hamburger Steak · Sashimi cá hồi
- Réserves — Có khách nhận xét xiên nướng mặn.
- Informations à vérifier — Chưa xác nhận có pizza.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

<details>
<summary>B2 · 10 candidats · 7 principaux + 3 alternatives</summary>

**1. The Home Pizza Nha Trang** · Principal

- Justification — The Home Pizza Nha Trang chuyên về pizza, cách 0,8 km; khách khen hương vị riêng và phục vụ chu đáo.
- Plats vérifiés — Pizza Cá Hồi · Pizza Hải Sản Phú Quốc · Pizza Phô Mai
- Réserves — Một số khách nhận xét món chưa hợp khẩu vị; có khách thấy chương trình biểu diễn hơi ồn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. MaXi's** · Principal

- Justification — MaXi's có nhiều lựa chọn pizza, cách 1,2 km; không gian ấm cúng và phục vụ được khách đánh giá tốt.
- Plats vérifiés — Pizza Burrata · Pizza Pepperoni · Pizza Quattro Formaggi
- Réserves — Một khách thấy pizza hơi mặn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Bottega 26** · Principal

- Justification — Bottega 26 chuyên pizza, chỉ cách 0,6 km, với không gian thoải mái.
- Plats vérifiés — FOUR CHEESE · MARGHERITA
- Réserves — Một số khách phản ánh pizza nhiều dầu hoặc thiếu sốt; có phản ánh chờ món lâu.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Pinsa De Roma** · Principal

- Justification — Pinsa De Roma cách 0,5 km; pizza và pinsa được khách khen về đế xốp, nhân đầy đặn.
- Plats vérifiés — PINSA MARGHERITA · PINSA NAPOLI
- Réserves — Có phản ánh chờ món lâu và một số món chưa đồng đều.
- Informations à vérifier — Chưa rõ giờ mở cửa vào tối dự kiến.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. K.HOUSE Restaurant** · Principal

- Justification — K.HOUSE Restaurant có pizza trong thực đơn, mở cửa vào giờ dự kiến và được khen về sự hiếu khách.
- Plats vérifiés — Pizza Bò Bulgogi/Bulgogi Pizza · Pizza Hải sản/Seafood Pizza · Pizza Margherita/Маргарита Пицца · Pizza Xúc Xích Pepperoni/Pepperoni Pizza
- Réserves — Một khách phản ánh gọi món sai hoặc thiếu và chờ lâu.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Bếp Nhà Thu** · Principal

- Justification — Bếp Nhà Thu cách chưa đến 1 km và có pizza miếng trong thực đơn.
- Plats vérifiés — Pizza miếng bò phô mai · Pizza miếng phô mai · Pizza miếng sốt phô mai
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ giờ mở cửa vào tối dự kiến và điều kiện dùng bữa tại chỗ.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Johnny Steak House 1** · Principal

- Justification — Johnny Steak House 1 rất gần, cách 0,14 km, và có nhiều lựa chọn pizza bên cạnh bít tết.
- Plats vérifiés — 4 Cheeses Pizza with Honey · Groud Beef and Cheese Chicago style Pizza · Margherita Pizza · Signature Nha Trang Seafood Pizza
- Réserves — Có phản ánh về phục vụ và độ chín bít tết chưa đúng yêu cầu.
- Informations à vérifier — Chưa rõ giờ mở cửa vào tối dự kiến.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Barrique Nha Trang** · Alternative

- Justification — Barrique Nha Trang là phương án bổ sung cho bữa tối kiểu Pháp; khách khen món ăn chỉn chu và không gian thuận tiện trò chuyện.
- Plats vérifiés — "Vol au Vent" d'Escargots de Bourgogne et Girolles à la crème de Morbier · Daube de boeuf Angus braisée "Bourguignonne" et écrasé de Pommes de terre · Tartare de filet de boeuf Angus et Coeurs d'Artichauts à la Romaine
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có thông tin về pizza.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. HỦ TIẾU CHÂU LINH** · Alternative

- Justification — HỦ TIẾU CHÂU LINH là lựa chọn bổ sung mang phong cách món Việt, mở cửa vào giờ dự kiến.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu nước · SỦI CẢO CHIÊN
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có thông tin về pizza và điều kiện dùng bữa tại chỗ.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Bún Riêu Cô [person redacted]** · Alternative

- Justification — Bún Riêu Cô [person redacted] là lựa chọn bổ sung nếu hai bạn muốn đổi sang bún riêu.
- Plats vérifiés — Bún riêu cua
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có thông tin về pizza, giờ mở cửa vào tối dự kiến và điều kiện dùng bữa tại chỗ.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>


### Steak

<details>
<summary>A3 · 20 candidats · 7 principaux + 3 alternatives</summary>

**1. MaXi's** · Principal

- Justification — Chuyên steak với nhiều lựa chọn; khách khen bít tết và không gian ấm cúng, phù hợp bữa tối hai người.
- Plats vérifiés — Porterhouse Steak · Ribeye Steak · Tenderloin Steak
- Réserves — Có phản ánh riêng về độ chín và lượng mỡ của T-bone.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Barrique Nha Trang** · Principal

- Justification — Bữa tối phong cách Pháp với nhiều phần bò trong thực đơn; khách khen món ăn chỉn chu và không gian thuận tiện trò chuyện.
- Plats vérifiés — Entrecôte "TEYS black" Angus Noir Mb4+ (Australia) · Faux filet "SATSUMA" Wagyu A5+ (Japan) · La Côte de Boeuf à l'os "STRANBROKE" Heritage Wagyu Mb4/5 (Australia)
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có nhận xét cụ thể về các món steak được gợi ý.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Norden Steakhouse** · Principal

- Justification — Nhà hàng chuyên steak rất gần; bít tết được khách khen ngon và mềm, không gian trang nhã.
- Plats vérifiés — Picanha · MS2+ / portion
- Réserves — Có các phản ánh riêng về độ mềm và độ chín của thịt; một khách báo ngón tay phục vụ chạm vào món mì.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Nhà hàng Green Home** · Principal

- Justification — Có steak thăn ngoại trong thực đơn, không gian nhiều cây xanh và phục vụ được khen chu đáo.
- Plats vérifiés — PAN-SEARED HOKUBE STRIPLOIN STEAK
- Réserves — Một khách phản ánh thịt bò dai; khách khác kể nhân viên dùng tay xé rau cho vào súp.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. TITO restaurant** · Principal

- Justification — Có nhiều lựa chọn steak trong không khí kiểu bar; khách khen món thịt và nhân viên thân thiện.
- Plats vérifiés — Chop Steak · Chuck Flap Tail Steak · Ribeye Steak
- Réserves — Một số khách thấy bàn ghế bất tiện hoặc không gian nóng; cũng có phản ánh về độ chín và nhiệt độ món ăn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Tiệm Phở Khói - Steamy Pho Restaurant** · Principal

- Justification — Quán phở có thêm hai lựa chọn steak sốt, gần và được khen phục vụ thân thiện.
- Plats vérifiés — STEAK BÒ SỐT KEM NẮM · STEAK BÒ SỐT TIÊU ĐEN
- Réserves — Một khách phản ánh vệ sinh kém và thùng rác dưới bàn đầy tràn.
- Informations à vérifier — Chưa có nhận xét cụ thể về hai món steak.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. HỦ TIẾU CHÂU LINH** · Principal

- Justification — Lựa chọn bò né kiểu Việt cho bữa tối hai người, với đánh giá tổng thể tích cực từ 10 lượt.
- Plats vérifiés — BÒ NÉ
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có nhận xét chi tiết về món bò né.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Shabu Ssam BBQ Restaurant** · Alternative

- Justification — Phương án bổ sung thiên về thịt nướng và lẩu, có combo bò dành cho hai người; khách khen thịt và phục vụ.
- Plats vérifiés — COMBO THỊT BÒ 2 NGƯỜI 2인용 소고기 세트 Beef Combo for 2 Persons Набор из говядины на 2 человека 双人牛肉套餐
- Réserves — Một khách phản ánh có tóc trong ramen; kết quả xử lý khiếu nại không rõ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Goen Restaurant** · Alternative

- Justification — Đổi vị sang món Nhật–Hàn, với suất Hamburg được khách khen đầy đặn và không gian riêng tư.
- Plats vérifiés — Hamburger Steak · Sashimi cá hồi
- Réserves — Hai khách nhận xét xiên nướng mặn; một người còn thấy xiên dai.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Kerala Palace Authentic Indian Restaurant** · Alternative

- Justification — Trải nghiệm bổ sung với ẩm thực Ấn Độ; khách khen gia vị và nhân viên hỗ trợ chọn món.
- Plats vérifiés — Tandoori Chicken · Veg Samoosa
- Réserves — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

<details>
<summary>B3 · 15 candidats · 7 principaux + 3 alternatives</summary>

**1. MaXi's** · Principal

- Justification — Chuyên bít tết, thực đơn có nhiều lựa chọn; khách khen món Âu và không gian ấm cúng. Cách khoảng 1,2 km.
- Plats vérifiés — Porterhouse Steak · Ribeye Steak · Striploin Steak · Tenderloin Steak
- Réserves — Có phản ánh riêng về độ chín và độ béo của T-bone.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Barrique Nha Trang** · Principal

- Justification — Bữa tối kiểu Pháp thanh lịch, có nhiều lựa chọn steak và không gian được khen phù hợp trò chuyện. Cách khoảng 0,7 km.
- Plats vérifiés — Entrecôte "TEYS black" Angus Noir Mb4+ (Australia) · Faux filet "SATSUMA" Wagyu A5+ (Japan) · Onglet de boeuf "ANB" Angus Mb2+ (Argentina)
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Norden Steakhouse** · Principal

- Justification — Nhà hàng chuyên steak gần nhất trong các lựa chọn hàng đầu, cách khoảng 0,4 km; khách có lời khen thịt mềm và không gian dễ chịu.
- Plats vérifiés — Picanha · MS2+ / portion
- Réserves — Một số khách phản ánh thịt dai, nhiều gân hoặc độ chín chưa như mong đợi. · Một khách phản ánh ngón tay nhân viên chạm vào món mì khi phục vụ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. TITO restaurant** · Principal

- Justification — Có nhiều món steak và không khí kiểu bar, phù hợp nếu hai bạn thích bữa tối sôi động; cách khoảng 0,7 km.
- Plats vérifiés — Chop Steak · Chuck Flap Tail Steak · Ribeye Steak
- Réserves — Một số khách phản ánh phòng nóng hoặc bàn ghế không thoải mái.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Nhà hàng Green Home** · Principal

- Justification — Có steak trong thực đơn, không gian nhiều cây xanh và phục vụ được khen chu đáo; cách khoảng 0,5 km.
- Plats vérifiés — PAN-SEARED HOKUBE STRIPLOIN STEAK
- Réserves — Một khách phản ánh thịt bò dai; khách khác kể nhân viên dùng tay xé rau cho vào súp.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. HỦ TIẾU CHÂU LINH** · Principal

- Justification — Lựa chọn bình dân kiểu địa phương với bò né trong thực đơn, cách khoảng 1,2 km.
- Plats vérifiés — BÒ NÉ (BEEF STEAK SIZZLING)
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có nhận xét chi tiết được cung cấp về món ăn hoặc không gian.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Tiệm Phở Khói - Steamy Pho Restaurant** · Principal

- Justification — Quán phở có thêm steak, thuận tiện nếu hai bạn muốn thực đơn đa dạng; cách khoảng 0,7 km.
- Plats vérifiés — STEAK BÒ SỐT KEM NẮM · STEAK BÒ SỐT TIÊU ĐEN
- Réserves — Một khách phản ánh vệ sinh kém và thùng rác dưới bàn đầy tràn; khách khác thấy quán hơi nóng.
- Informations à vérifier — Chưa có nhận xét cụ thể được cung cấp về steak.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Shabu Ssam BBQ Restaurant** · Alternative

- Justification — Phương án bổ sung theo kiểu BBQ, có set bò dành cho hai người; khách khen thịt và phục vụ, cách khoảng 0,7 km.
- Plats vérifiés — COMBO THỊT BÒ 2 NGƯỜI 2인용 소고기 세트 Beef Combo for 2 Persons Набор из говядины на 2 человека 双人牛肉套餐
- Réserves — Một khách phản ánh có tóc trong ramen; kết quả xử lý yêu cầu bỏ món khỏi hóa đơn chưa rõ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Cơm Gà Xối Mắm B-Food** · Alternative

- Justification — Phương án bổ sung với cơm gà, gần khoảng 0,5 km và có điểm đánh giá tổng thể cao.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà · Cơm gà xé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa có nhận xét chi tiết được cung cấp về món ăn hoặc không gian.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Bún Riêu Cô [person redacted]** · Alternative

- Justification — Phương án bổ sung nhẹ nhàng hơn với bún riêu, cách khoảng 3,4 km.
- Plats vérifiés — Bún riêu cua
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ quán có mở cửa vào 19:00 ngày dự kiến hay không. · Chưa có nhận xét chi tiết được cung cấp về món ăn hoặc không gian.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>


### Món Nhật

<details>
<summary>A4 · 20 candidats · 2 principaux + 8 alternatives</summary>

**1. Goen Restaurant** · Principal

- Justification — Nhà hàng Nhật–Hàn gần bạn, được khen về món ăn và không gian riêng tư, dễ chịu cho hai người.
- Plats vérifiés — Salmon Sushi Roll · Sashimi cá hồi · Udon
- Réserves — Một số khách thấy xiên nướng hơi mặn; một khách nhận xét xiên dai.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Nhà hàng hải sản có lựa chọn món Nhật trong thực đơn; khách khen hải sản tươi và nhân viên hỗ trợ chọn món.
- Plats vérifiés — SASHIMI SỐT WASABI · Shrimp Tempura
- Réserves — Có phản hồi không hài lòng về sashimi cá hồi; một khách thấy nhạc quá lớn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Shabu Ssam BBQ Restaurant** · Alternative

- Justification — Lựa chọn bổ sung với trải nghiệm nướng kiểu Hàn, có set dành cho hai người; thịt, hải sản và phục vụ được khen.
- Plats vérifiés — COMBO THỊT BÒ 2 NGƯỜI 2인용 소고기 세트 Beef Combo for 2 Persons Набор из говядины на 2 человека 双人牛肉套餐
- Réserves — Một khách phản ánh có tóc trong ramen; kết quả xử lý yêu cầu của khách không được xác nhận.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Nhà hàng Green Home** · Alternative

- Justification — Lựa chọn bổ sung với thực đơn đa dạng và món teriyaki; khách khen không gian xanh và phục vụ.
- Plats vérifiés — Teriyaki Seabass · VIETNAMESE SHAKING BEEF
- Réserves — Một khách phản ánh nhân viên dùng tay xé rau cho vào súp.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Barrique Nha Trang** · Alternative

- Justification — Đổi sang bữa tối kiểu Pháp: khách khen món ăn chỉn chu và không gian ấm cúng để trò chuyện.
- Plats vérifiés — "Vol au Vent" d'Escargots de Bourgogne et Girolles à la crème de Morbier · Tartare de filet de boeuf Angus et Coeurs d'Artichauts à la Romaine
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Kerala Palace Authentic Indian Restaurant** · Alternative

- Justification — Đổi vị sang món Ấn, rất gần bạn; nhân viên được khen chu đáo và hỗ trợ chọn món, điều chỉnh độ cay.
- Plats vérifiés — Butter Chicken · Tandoori Chicken
- Réserves — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. The Home Pizza Nha Trang** · Alternative

- Justification — Lựa chọn pizza cho hai người, với không gian được khách khen thoáng và có góc nhìn ra biển.
- Plats vérifiés — Margherita · Pizza Cá Hồi
- Réserves — Có khách thấy hơi ồn khi có biểu diễn; một khách phản ánh bàn đặt trước không được giữ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. MaXi's** · Alternative

- Justification — Đổi sang món Ý và món Âu trong không gian ấm cúng; phục vụ được khen chu đáo.
- Plats vérifiés — Lasagne Classic · Ribeye Steak
- Réserves — Có phản hồi trái chiều riêng lẻ về độ chín và độ nhiều mỡ của T-bone.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. NHÀ HÀNG CẢM [person redacted]** · Alternative

- Justification — Lựa chọn món Việt gần bạn, với bún chả và nhiều món hải sản trong thực đơn.
- Plats vérifiés — Bún chả Hà Nội · Nem lụi
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. HỦ TIẾU CHÂU LINH** · Alternative

- Justification — Đổi sang bữa hủ tiếu bình dân kiểu quán ăn đường phố, cách bạn khoảng 1,2 km.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu nước
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

<details>
<summary>B4 · 10 candidats · 2 principaux + 8 alternatives</summary>

**1. Goen Restaurant** · Principal

- Justification — Nhà hàng Nhật–Hàn cách 0,6 km, được khen về món ăn và không gian riêng tư, phù hợp bữa tối hai người.
- Plats vérifiés — Sashimi cá hồi · Salmon Sushi Roll · Cold Udon
- Réserves — Một số khách nhận xét xiên nướng mặn; một người còn thấy xiên dai.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Nhà hàng hải sản cách 1,2 km, có các món sashimi và tempura trong thực đơn; hải sản và không gian được nhiều khách khen.
- Plats vérifiés — SASHIMI SỐT WASABI · Shrimp Tempura
- Réserves — Một khách cho rằng sashimi cá hồi dùng cá đông lạnh; trải nghiệm hải sản có phản hồi trái chiều.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Shabu Ssam BBQ Restaurant** · Alternative

- Justification — Phương án bổ sung với trải nghiệm nướng và lẩu, cách 0,7 km; có set bò dành cho hai người và phục vụ được khen chu đáo.
- Plats vérifiés — COMBO THỊT BÒ 2 NGƯỜI 2인용 소고기 세트 Beef Combo for 2 Persons Набор из говядины на 2 человека 双人牛肉套餐
- Réserves — Một khách phản ánh có tóc trong ramen; đây là phản ánh riêng lẻ.
- Informations à vérifier — Chưa xác nhận món Nhật.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Barrique Nha Trang** · Alternative

- Justification — Phương án bổ sung theo phong cách Pháp, cách 0,7 km; khách khen món ăn chỉn chu và không gian thuận tiện trò chuyện.
- Plats vérifiés — Cassolette de St Jacques et Crevettes à la fondue de Poireaux · Daube de boeuf Angus braisée "Bourguignonne" et écrasé de Pommes de terre · Tartare de filet de boeuf Angus et Coeurs d'Artichauts à la Romaine
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa xác nhận món Nhật.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Kerala Palace Authentic Indian Restaurant** · Alternative

- Justification — Phương án bổ sung với ẩm thực Ấn Độ, chỉ cách 0,3 km; nhân viên được khen hỗ trợ chọn món và điều chỉnh độ cay.
- Plats vérifiés — Butter Chicken · Butter Naan
- Réserves — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Chưa xác nhận món Nhật.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Cơm Gà Xối Mắm B-Food** · Alternative

- Justification — Phương án bổ sung với cơm gà, cách 0,5 km và có điểm đánh giá cao từ 150 lượt.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa xác nhận món Nhật.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. HỦ TIẾU CHÂU LINH** · Alternative

- Justification — Phương án bổ sung với hủ tiếu, cách 1,2 km; thực đơn có lựa chọn hủ tiếu hai tô.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu nước
- Réserves — Điểm đánh giá hiện dựa trên 10 lượt.
- Informations à vérifier — Chưa xác nhận món Nhật.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Bếp Nhà Thu** · Alternative

- Justification — Phương án bổ sung với thực đơn đa dạng, cách 0,9 km và có điểm đánh giá cao từ 79 lượt.
- Plats vérifiés — Bún thịt nướng · cơm tấm · COM TRON HAN QUOC
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa xác nhận món Nhật. · Chưa rõ quán có mở lúc 19:00 ngày dự kiến hay không.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Bún Riêu Cô [person redacted]** · Alternative

- Justification — Phương án bổ sung với bún riêu cua, cách 3,4 km.
- Plats vérifiés — Bún riêu cua
- Réserves — Điểm đánh giá hiện dựa trên 13 lượt.
- Informations à vérifier — Chưa xác nhận món Nhật. · Chưa rõ quán có mở lúc 19:00 ngày dự kiến hay không.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Mì Hoành Thánh Phúc Ký** · Alternative

- Justification — Phương án bổ sung là một quán mì cách 11,2 km, nếu hai bạn muốn đổi sang trải nghiệm khác.
- Plats vérifiés — Aucun plat proposé
- Réserves — Điểm đánh giá hiện dựa trên 13 lượt.
- Informations à vérifier — Chưa có thực đơn để xác nhận món Nhật hoặc gợi ý món cụ thể. · Chưa rõ quán có mở lúc 19:00 ngày dự kiến hay không.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>


### Món chay

<details>
<summary>A5 · 20 candidats · 4 principaux + 6 alternatives</summary>

**1. Hủ Tiếu Khô Chay** · Principal

- Justification — Hủ Tiếu Khô Chay chuyên món chay, cách khoảng 0,44 km và có điểm đánh giá 4,95/5.
- Plats vérifiés — Hủ tiếu khô chay · Hamburger chay
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ chỗ ngồi tại quán cho hai người.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Mắm Restaurant - Hidden Vietnamese Flavors** · Principal

- Justification — Mắm Restaurant - Hidden Vietnamese Flavors có món chay trong thực đơn, cách khoảng 0,56 km và đã được khách ghi nhận là phù hợp cho nhóm.
- Plats vérifiés — Mì xào chay rau nấm
- Réserves — Một số khách phản ánh chờ lâu hoặc bị sót món.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Bánh mì Út Thương** · Principal

- Justification — Bánh mì Út Thương là lựa chọn ăn nhẹ gần đó, cách khoảng 0,53 km, với bánh mì chay được ghi trên thực đơn.
- Plats vérifiés — Tofu Vegetarian · Fried Egg Cheese Vegetarian
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ chỗ ngồi tại quán cho hai người.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Bottega 26** · Principal

- Justification — Bottega 26 đổi vị với món Ý chay; quán cách khoảng 0,57 km và đã được khách ghi nhận là phù hợp cho nhóm.
- Plats vérifiés — VEGETARIAN CANNELLONI
- Réserves — Một số khách nhận xét hương vị món ăn chưa đồng đều.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Kerala Palace Authentic Indian Restaurant** · Alternative

- Justification — Kerala Palace Authentic Indian Restaurant là lựa chọn bổ sung theo phong cách Ấn Độ, cách khoảng 0,32 km; khách đánh giá cao sự hỗ trợ chọn món.
- Plats vérifiés — Veg Chettinadu · Veg Korma · Veg Samoosa
- Réserves — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Nên hỏi quán về thành phần nếu hai bạn ăn chay nghiêm ngặt.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. MaXi's** · Alternative

- Justification — MaXi's bổ sung trải nghiệm ẩm thực Âu, có ghi nhận lựa chọn chay và được khen về phục vụ; cách khoảng 1,23 km.
- Plats vérifiés — Aucun plat proposé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Cần hỏi quán món nào phù hợp với cách ăn chay của hai bạn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Shabu Ssam BBQ Restaurant** · Alternative

- Justification — Shabu Ssam BBQ Restaurant mang đến trải nghiệm nướng và lẩu khác biệt, có ghi nhận lựa chọn chay và được khen phục vụ chu đáo.
- Plats vérifiés — Aucun plat proposé
- Réserves — Một khách phản ánh có tóc trong mì; đây là báo cáo riêng lẻ.
- Informations à vérifier — Chưa có món chay cụ thể được xác nhận trong thực đơn; nên hỏi quán trước.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Stockholm Bistro & Co-working \| Coworking Space in Nha Trang** · Alternative

- Justification — Stockholm Bistro & Co-working \| Coworking Space in Nha Trang là lựa chọn bổ sung kiểu Âu, cách khoảng 0,46 km và có ghi nhận lựa chọn chay.
- Plats vérifiés — Aucun plat proposé
- Réserves — Nhiều khách phản ánh chờ lâu hoặc món cùng bàn ra lệch nhau.
- Informations à vérifier — Cần hỏi quán món và thành phần phù hợp với cách ăn chay của hai bạn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. OPTIMIST Casual Cafe** · Alternative

- Justification — OPTIMIST Casual Cafe bổ sung không khí quán cà phê thư giãn, cách khoảng 0,46 km và có ghi nhận lựa chọn chay.
- Plats vérifiés — Aucun plat proposé
- Réserves — Một khách báo có tóc trong thức ăn và mảnh nhựa trong cà phê; đây là phản ánh riêng lẻ.
- Informations à vérifier — Cần xác nhận món phù hợp với cách ăn chay của hai bạn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Norden Steakhouse** · Alternative

- Justification — Norden Steakhouse là lựa chọn bổ sung thiên về bít tết, cách khoảng 0,41 km và có ghi nhận lựa chọn chay.
- Plats vérifiés — Aucun plat proposé
- Réserves — Một khách phản ánh ngón tay người phục vụ chạm vào món khi mang ra.
- Informations à vérifier — Cần hỏi quán món chay cụ thể và chỗ ngồi cho hai người.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

<details>
<summary>B5 · 10 candidats · 4 principaux + 6 alternatives</summary>

**1. Hủ Tiếu Khô Chay** · Principal

- Justification — Chuyên món chay, rất gần và được đánh giá 4,95/5; phù hợp để ưu tiên cho bữa tối của hai bạn.
- Plats vérifiés — Hamburger chay · Hủ tiếu khô chay
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ chỗ ngồi tại quán.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Mắm Restaurant - Hidden Vietnamese Flavors** · Principal

- Justification — Nhà hàng Việt gần bạn, có món chay được ghi trong thực đơn và từng đón các nhóm khách.
- Plats vérifiés — Mì xào chay rau nấm
- Réserves — Một số khách phản ánh chờ lâu hoặc bị sót món.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Bánh mì Út Thương** · Principal

- Justification — Lựa chọn bánh mì chay gần bạn, thuận tiện nếu hai người muốn một bữa tối đơn giản.
- Plats vérifiés — Fried Egg Cheese Vegetarian · Tofu Vegetarian
- Réserves — Món trứng phô mai không phù hợp nếu bạn kiêng trứng hoặc sữa.
- Informations à vérifier — Chưa rõ chỗ ngồi tại quán.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Bottega 26** · Principal

- Justification — Đổi vị với ẩm thực Ý và món chay được ghi trong thực đơn; không gian được nhận xét ấm cúng.
- Plats vérifiés — VEGETARIAN CANNELLONI
- Réserves — Một số khách nhận xét món mì thiếu hương vị; quán có nhạc sống.
- Informations à vérifier — Nên xác nhận thành phần món nếu bạn kiêng trứng hoặc sữa.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Kerala Palace Authentic Indian Restaurant** · Alternative

- Justification — Phương án bổ sung theo phong cách Ấn Độ, rất gần; khách khen nhân viên thân thiện và hỗ trợ chọn món.
- Plats vérifiés — Veg Korma · Veg Samoosa
- Réserves — Một khách phản ánh phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Nên xác nhận thành phần và cách chế biến phù hợp với chế độ ăn của bạn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. MaXi's** · Alternative

- Justification — Phương án bổ sung cho bữa tối kiểu Âu, với không gian ấm cúng và phục vụ được khen chu đáo.
- Plats vérifiés — Aucun plat proposé
- Réserves — Thực đơn thiên về bít tết và các món Âu.
- Informations à vérifier — Chưa xác nhận được món cụ thể phù hợp với chế độ ăn chay của bạn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Stockholm Bistro & Co-working \| Coworking Space in Nha Trang** · Alternative

- Justification — Phương án bổ sung gần bạn nếu muốn trải nghiệm bistro Bắc Âu trong không gian kết hợp làm việc.
- Plats vérifiés — Aucun plat proposé
- Réserves — Một số khách phản ánh chờ lâu hoặc món cùng bàn ra lệch nhau.
- Informations à vérifier — Cần xác nhận thành phần món phù hợp với chế độ ăn chay.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. OPTIMIST Casual Cafe** · Alternative

- Justification — Phương án bổ sung kiểu quán cà phê gần bạn, được khen có không gian ấm cúng và nhân viên thân thiện.
- Plats vérifiés — Aucun plat proposé
- Réserves — Một khách phản ánh có tóc trong thức ăn và mảnh nhựa trong cà phê; đây là phản ánh riêng lẻ. · Có khách phản ánh chờ lâu khi quán đông.
- Informations à vérifier — Cần xác nhận thành phần món phù hợp với chế độ ăn chay.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Shabu Ssam BBQ Restaurant** · Alternative

- Justification — Phương án bổ sung theo kiểu BBQ gia đình, được khách khen phục vụ chu đáo và không gian ấm cúng.
- Plats vérifiés — Aucun plat proposé
- Réserves — Thực đơn được cung cấp chủ yếu là thịt và hải sản. · Một khách phản ánh có tóc trong ramen; đây là phản ánh riêng lẻ.
- Informations à vérifier — Chưa có món chay cụ thể được ghi nhận trong thực đơn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Norden Steakhouse** · Alternative

- Justification — Phương án bổ sung gần bạn nếu muốn trải nghiệm nhà hàng bít tết có không gian trang nhã.
- Plats vérifiés — Aucun plat proposé
- Réserves — Thực đơn được cung cấp thiên về thịt. · Một khách phản ánh ngón tay người phục vụ chạm vào món khi mang ra.
- Informations à vérifier — Chưa xác nhận được món cụ thể phù hợp với chế độ ăn chay của bạn.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>


### Sans catégorie précise

<details>
<summary>A6 · 20 candidats · 7 principaux + 3 alternatives</summary>

**1. Barrique Nha Trang** · Principal

- Justification — Bữa tối kiểu Pháp ấm cúng cho hai người, cách khoảng 0,66 km; khách khen món ăn chỉn chu và không gian dễ trò chuyện.
- Plats vérifiés — "Vol au Vent" d'Escargots de Bourgogne et Girolles à la crème de Morbier · Tartare de filet de boeuf Angus et Coeurs d'Artichauts à la Romaine
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Kerala Palace Authentic Indian Restaurant** · Principal

- Justification — Lựa chọn món Ấn gần nhất, cách khoảng 0,32 km; khách khen gia vị và sự hỗ trợ chọn món, điều chỉnh độ cay.
- Plats vérifiés — Butter Chicken · Masala Dosa · Tandoori Chicken
- Réserves — Một khách cho biết có thể phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Cơm Gà Xối Mắm B-Food** · Principal

- Justification — Quán cơm gà gần, cách khoảng 0,51 km, phù hợp nếu hai bạn muốn bữa tối đơn giản; điểm đánh giá 4,99/5 từ 150 lượt.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Shabu Ssam BBQ Restaurant** · Principal

- Justification — Bữa tối nướng dành cho hai người, cách khoảng 0,72 km; khách thường khen món ăn và sự chu đáo của nhân viên.
- Plats vérifiés — COMBO THỊT BÒ & HẢI SẢN ĐẶC BIỆT 특선 소고기 & 해산물 세트 Special Beef & Seafood Combo Специальный набор из говядины и морепродуктов 特选牛肉海鲜拼盘 · COMBO THỊT BÒ 2 NGƯỜI 2인용 소고기 세트 Beef Combo for 2 Persons Набор из говядины на 2 человека 双人牛肉套餐
- Réserves — Một khách phản ánh có tóc trong ramen; đây là phản ánh riêng lẻ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. The Home Pizza Nha Trang** · Principal

- Justification — Một lựa chọn pizza cho hai người, cách khoảng 0,8 km; khách khen phục vụ và không gian thoáng.
- Plats vérifiés — Margherita · Pepperoni · Pizza Cá Hồi
- Réserves — Có khách thấy chương trình biểu diễn hơi ồn; một khách phản ánh bàn đã đặt bị giao cho người khác.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Nhà hàng Green Home** · Principal

- Justification — Thực đơn đa dạng cho hai người, cách khoảng 0,5 km; khách khen hải sản và không gian nhiều cây xanh.
- Plats vérifiés — GRILLED SQUID & RICE · VIETNAMESE SHAKING BEEF
- Réserves — Một khách kể nhân viên dùng tay xé rau cho vào súp; báo cáo không xác nhận hậu quả sức khỏe. · Một số khách phản ánh chất lượng vài món chưa đồng đều.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Hủ Tiếu Khô Chay** · Principal

- Justification — Lựa chọn món chay gần, cách khoảng 0,44 km, cho bữa tối nhẹ; điểm đánh giá 4,95/5 từ 37 lượt.
- Plats vérifiés — Gỏi cuốn · Hủ tiếu khô chay
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Goen Restaurant** · Alternative

- Justification — Phương án bổ sung theo phong cách Nhật–Hàn, cách khoảng 0,59 km; khách khen không gian sạch và riêng tư cho bữa ăn đôi.
- Plats vérifiés — Hamburger Steak · Sashimi cá hồi
- Réserves — Hai khách nhận xét xiên nướng mặn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. MaXi's** · Alternative

- Justification — Phương án bổ sung kiểu Âu với pizza và bít tết, cách khoảng 1,23 km; khách khen không gian ấm cúng và phục vụ chu đáo.
- Plats vérifiés — Pizza Pepperoni · Ribeye Steak
- Réserves — Hai khách có góp ý khác nhau về món T-bone; một khách khác thấy pizza hơi mặn.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. NHÀ HÀNG CẢM [person redacted]** · Alternative

- Justification — Phương án bổ sung với món Việt và hải sản, cách khoảng 0,41 km; điểm đánh giá 4,95/5 từ 150 lượt.
- Plats vérifiés — Bún chả Hà Nội · Nem lụi · Sò điệp nướng phô mai
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

<details>
<summary>B6 · 10 candidats · 7 principaux + 3 alternatives</summary>

**1. Kerala Palace Authentic Indian Restaurant** · Principal

- Justification — Ẩm thực Ấn Độ đa dạng, gần vị trí của bạn; khách khen gia vị và sự hỗ trợ chọn món. Có lịch mở cửa lúc 19:00.
- Plats vérifiés — Butter Chicken · Garlic Naan · Masala Dosa
- Réserves — Một khách cho biết có thể phải xếp hàng lâu khi quán đông.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Barrique Nha Trang** · Principal

- Justification — Bữa tối kiểu Pháp cho hai người, với không gian được khách mô tả ấm cúng và thuận tiện trò chuyện. Có lịch mở cửa lúc 19:00.
- Plats vérifiés — "Vol au Vent" d'Escargots de Bourgogne et Girolles à la crème de Morbier · Daube de boeuf Angus braisée "Bourguignonne" et écrasé de Pommes de terre · Duo de Poissons et Coquillages de Nha Trang, Beurre blanc et Ratatouille Provençale
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. Shabu Ssam BBQ Restaurant** · Principal

- Justification — Lựa chọn nướng cho hai người với combo dành riêng cho hai; khách khen thịt, hải sản và phục vụ. Có lịch mở cửa lúc 19:00.
- Plats vérifiés — COMBO THỊT BÒ 2 NGƯỜI 2인용 소고기 세트 Beef Combo for 2 Persons Набор из говядины на 2 человека 双人牛肉套餐 · COMBO THỊT BÒ & HẢI SẢN ĐẶC BIỆT 특선 소고기 & 해산물 세트 Special Beef & Seafood Combo Специальный набор из говядины и морепродуктов 特选牛肉海鲜拼盘
- Réserves — Một khách phản ánh có tóc trong ramen; kết quả xử lý cuối cùng không rõ.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. Cơm Gà Xối Mắm B-Food** · Principal

- Justification — Quán cơm gà gần vị trí của bạn, có nhiều lựa chọn phần gà và lịch mở cửa lúc 19:00.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà · Cơm gà xé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. HỦ TIẾU CHÂU LINH** · Principal

- Justification — Lựa chọn hủ tiếu và món ăn kiểu đường phố cho bữa tối; có lịch mở cửa lúc 19:00.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu nước · SỦI CẢO CHIÊN
- Réserves — Aucune réserve formulée
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Bếp Nhà Thu** · Principal

- Justification — Thực đơn đa dạng từ cơm, bún đến mì Ý, phù hợp nếu hai người muốn chọn món khác nhau.
- Plats vérifiés — Bún thịt nướng · cơm tấm · MÌ Ý SPAGHETTI SỐT BÒ BẰM
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19:00 hay không.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Bún Riêu Cô [person redacted]** · Principal

- Justification — Lựa chọn gọn nhẹ với chuyên món bún riêu.
- Plats vérifiés — Bún riêu cua
- Réserves — Aucune réserve formulée
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19:00 hay không.
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Goen Restaurant** · Alternative

- Justification — Phương án bổ sung kiểu Nhật–Hàn, với không gian được khách nhận xét dễ chịu và riêng tư; có lịch mở cửa lúc 19:00.
- Plats vérifiés — Hamburger Steak · Salmon Sushi Roll · Sashimi cá hồi
- Réserves — Có khách nhận xét xiên nướng mặn; một khách cũng thấy xiên dai.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Tiệm Phở Khói - Steamy Pho Restaurant** · Alternative

- Justification — Phương án bổ sung cho bữa phở; khách khen nước dùng và thịt bò. Có lịch mở cửa lúc 19:00.
- Plats vérifiés — PHỞ BÒ NAM · PHỞ BÒ TÁI · PHỞ ĐẶC BIỆT
- Réserves — Một khách phản ánh quán rất bẩn và thùng rác dưới bàn đầy tràn; một khách khác thấy quán hơi nóng.
- Informations à vérifier — Aucune précision ajoutée
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. Bánh cuốn Quỳnh Hoa** · Alternative

- Justification — Phương án bổ sung nhẹ nhàng với bánh cuốn; khách khen nước chấm và phục vụ nhanh.
- Plats vérifiés — Bánh ướt thịt nướng · Mẹt bánh cuốn (1 personne) · Nem phần
- Réserves — Một khách cho biết khu ngồi ngoài trời không đáp ứng được chỗ ngồi khi trời mưa.
- Informations à vérifier — Chưa rõ quán có mở cửa lúc 19:00 hay không.
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>


### Multicritère

<details>
<summary>A7 · 20 candidats · 7 principaux + 3 alternatives</summary>

**1. Nhà hàng Green Home** · Principal

- Justification — Có nhiều món hải sản; khách khen cá và hải sản tươi. Không gian phù hợp gia đình, có khu vực máy lạnh và từng đón nhóm.
- Plats vérifiés — GRILLED LOBSTER GARLIC BUTTER / MELTED CHEESE · GRILLED PRAWNS · SWEET & SOUR STIR-FRIED SQUID
- Réserves — Một khách thấy nhạc chưa hợp không khí thư giãn.
- Informations à vérifier — Độ yên tĩnh lúc 19:00 · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Chuyên hải sản, từng đón nhóm; khách khen hải sản tươi và không gian phù hợp bữa ăn gia đình.
- Plats vérifiés — LẨU THÁI HẢI SẢN · MỰC TƯƠI CHIÊN GIÒN · SEAFOOD STEAMED WITH MUSHROOMS
- Réserves — Một khách phản ánh nhạc quá lớn; khách khác cho biết nhà hàng đã đáp ứng yêu cầu giảm nhạc.
- Informations à vérifier — Máy lạnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. MaXi's** · Principal

- Justification — Nhà hàng gia đình có món hải sản, từng đón nhóm; khách khen không gian ấm cúng và máy lạnh dễ chịu.
- Plats vérifiés — Seafood Fried Rice · Stir-fried Egg Noodles with Seafood · Tagliatelle al Salmon
- Réserves — Chuyên về pizza và bít tết hơn là hải sản; nhận xét yên tĩnh không bảo đảm đúng vào giờ ăn tối.
- Informations à vérifier — Độ tươi của hải sản · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. I Restaurant** · Principal

- Justification — Chuyên hải sản, gần vị trí của bạn và từng đón nhóm; có khách khen hàu tươi và không gian yên tĩnh.
- Plats vérifiés — Cua gạch sốt bơ tỏi · Nghêu hấp sả · Tôm hùm nướng bơ tỏi
- Réserves — Nhà hàng có nhạc sống, nên độ yên tĩnh có thể thay đổi. · Hai khách riêng biệt phản ánh mực chưa làm sạch; cũng có phản ánh riêng về cá hồi chưa chín kỹ và trai còn sống.
- Informations à vérifier — Máy lạnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên** · Principal

- Justification — Lựa chọn bánh canh hải sản; một gia đình khen phòng máy lạnh khi ăn tối, và có khách khen ghẹ, tôm tít ngon.
- Plats vérifiés — Ú Nu Vip (càng ghẹ, tôm tít, chả mực)
- Réserves — Có phản ánh phục vụ chậm; khách cũng từng thấy nóng khi điều hòa không bật.
- Informations à vérifier — Giờ mở cửa tại thời điểm dùng bữa · Độ yên tĩnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. NHÀ HÀNG CẢM [person redacted]** · Principal

- Justification — Gần vị trí của bạn, có nhiều món hải sản và điểm đánh giá 4,95/5 từ 150 lượt.
- Plats vérifiés — Mì xào hải sản · Mực chiên giòn · Sò điệp nướng phô mai
- Réserves — Aucune réserve formulée
- Informations à vérifier — Độ tươi của hải sản · Độ yên tĩnh và mức phù hợp cho gia đình · Máy lạnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**7. Bánh Canh [person redacted] - Mai Xuân Thưởng** · Principal

- Justification — Chuyên bánh canh cua, có nhiều lựa chọn cho bữa ăn hải sản và từng đón nhóm.
- Plats vérifiés — Bánh canh cua + mực · Bánh canh cua + tôm tít · Bánh canh cua đặc biệt
- Réserves — Cách khoảng 4,3 km, xa hơn các lựa chọn chính khác.
- Informations à vérifier — Độ tươi của hải sản · Độ yên tĩnh và mức phù hợp cho gia đình · Máy lạnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Phở Hát Giang** · Alternative

- Justification — Phương án bổ sung nếu gia đình muốn đổi sang phở; quán từng đón nhóm và được ghi nhận phù hợp gia đình.
- Plats vérifiés — Aucun plat proposé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Độ yên tĩnh · Máy lạnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Cơm Gà Xối Mắm B-Food** · Alternative

- Justification — Phương án bổ sung gần vị trí của bạn nếu muốn đổi sang cơm gà; điểm đánh giá 4,99/5 từ 150 lượt.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà
- Réserves — Aucune réserve formulée
- Informations à vérifier — Độ yên tĩnh và mức phù hợp cho gia đình · Máy lạnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. HỦ TIẾU CHÂU LINH** · Alternative

- Justification — Phương án bổ sung cho gia đình muốn đổi sang hủ tiếu, cách khoảng 1,2 km.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu 2 tô Xương
- Réserves — Điểm 5/5 dựa trên 10 lượt đánh giá.
- Informations à vérifier — Độ yên tĩnh và mức phù hợp cho gia đình · Máy lạnh · Bàn cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

<details>
<summary>B7 · 12 candidats · 7 principaux + 3 alternatives</summary>

**1. Mai Hương Restaurant - Nha Trang** · Principal

- Justification — Chuyên hải sản, được khách khen tươi và có nhận xét phù hợp bữa ăn gia đình; cách khoảng 1,2 km.
- Plats vérifiés — LẨU CÁ MÚ NẤU CHUA · LẨU GHẸ · MỰC TƯƠI CHIÊN GIÒN · Shrimp Tempura
- Réserves — Một khách thấy nhạc quá lớn, dù một lượt khác ghi nhận nhà hàng đã giảm nhạc theo yêu cầu.
- Informations à vérifier — Máy lạnh · Khả năng xếp chỗ cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**2. Bánh Canh [person redacted] Miền Biển - CN2 Thái Nguyên** · Principal

- Justification — Lựa chọn bánh canh hải sản gần nhà, khoảng 0,7 km; một gia đình đánh giá tích cực phòng máy lạnh khi ăn tối.
- Plats vérifiés — Ú Nu Vip (càng ghẹ, tôm tít, chả mực)
- Réserves — Có phản ánh điều hòa không bật khiến quán nóng và ngột ngạt; nhiều khách cũng phản ánh phục vụ chậm.
- Informations à vérifier — Giờ mở cửa lúc 19:00 · Độ yên tĩnh · Khả năng xếp chỗ cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**3. I Restaurant** · Principal

- Justification — Nhà hàng gia đình chuyên hải sản, cách khoảng 0,6 km; có khách khen hàu tươi và không gian yên tĩnh.
- Plats vérifiés — Baked oysters · Cua gạch sốt bơ tỏi · Nghêu hấp sả · Tôm hấp muối hạt
- Réserves — Hai khách riêng biệt phản ánh mực chưa làm sạch; các phản ánh khác nêu cá hồi chưa chín kỹ và trai còn sống. Đây là thông tin từ đánh giá, chưa xác minh nguyên nhân.
- Informations à vérifier — Máy lạnh · Khả năng xếp chỗ cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**4. NHÀ HÀNG CẢM [person redacted]** · Principal

- Justification — Có nhiều món hải sản trên thực đơn và rất gần, khoảng 0,4 km.
- Plats vérifiés — Cá diêu hồng chiên bơ tỏi · Mực chiên giòn · Sò điệp nướng phô mai · Tôm sốt bơ tỏi
- Réserves — Aucune réserve formulée
- Informations à vérifier — Độ tươi của hải sản · Độ yên tĩnh · Mức độ phù hợp cho gia đình và chỗ cho 6 người · Máy lạnh
- Critères non satisfaits — Aucun critère déclaré non satisfait

**5. Bánh Canh [person redacted] - Mai Xuân Thưởng** · Principal

- Justification — Chuyên bánh canh cua, có ghi nhận phục vụ nhóm; phù hợp nếu gia đình muốn một bữa hải sản kiểu món nước.
- Plats vérifiés — Bánh canh cua + mực · Bánh canh cua + tôm tít · Bánh canh cua đặc biệt
- Réserves — Cách khoảng 4,3 km và lịch mở cửa ghi đến 20:00, chỉ một giờ sau thời điểm dự kiến.
- Informations à vérifier — Độ tươi của hải sản · Độ yên tĩnh · Máy lạnh · Khả năng xếp chỗ cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**6. Nhà hàng hải sản JJ Seafood** · Principal

- Justification — Chuyên hải sản, cách khoảng 0,5 km; có khách khen đồ ăn tươi.
- Plats vérifiés — Cá mú nướng mọi · Mực lá hấp hành · Sò điệp nướng mỡ hành · Tôm sú nướng muối ớt xanh
- Réserves — Nhiều khách phản ánh nóng; cũng có nhận xét về nhạc lớn và mùi khói bám quần áo.
- Informations à vérifier — Máy lạnh · Mức độ phù hợp cho gia đình và chỗ cho 6 người
- Critères non satisfaits — Có phản ánh về tiếng nhạc lớn, trái với mong muốn yên tĩnh.

**7. Bánh Canh [person redacted] Ân** · Principal

- Justification — Quán bánh canh tôm tít rất gần, khoảng 0,4 km, dành cho gia đình muốn đổi sang món nước.
- Plats vérifiés — Bánh canh tôm tít
- Réserves — Aucune réserve formulée
- Informations à vérifier — Giờ mở cửa lúc 19:00 · Độ tươi của hải sản · Độ yên tĩnh · Mức độ phù hợp cho gia đình và chỗ cho 6 người · Máy lạnh
- Critères non satisfaits — Aucun critère déclaré non satisfait

**8. Phở Hát Giang** · Alternative

- Justification — Phương án bổ sung với phở thay cho hải sản; có ghi nhận phù hợp gia đình và phục vụ nhóm, cách khoảng 1,3 km.
- Plats vérifiés — Aucun plat proposé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Độ yên tĩnh · Máy lạnh · Khả năng xếp chỗ cho 6 người
- Critères non satisfaits — Aucun critère déclaré non satisfait

**9. Cơm Gà Xối Mắm B-Food** · Alternative

- Justification — Phương án bổ sung gần nhà, khoảng 0,5 km, nếu gia đình muốn đổi sang cơm gà.
- Plats vérifiés — Cơm gà cánh gà · Cơm gà đùi gà · Cơm gà xé
- Réserves — Aucune réserve formulée
- Informations à vérifier — Độ yên tĩnh · Mức độ phù hợp cho gia đình và chỗ cho 6 người · Máy lạnh
- Critères non satisfaits — Aucun critère déclaré non satisfait

**10. HỦ TIẾU CHÂU LINH** · Alternative

- Justification — Phương án bổ sung với hủ tiếu, cách khoảng 1,2 km nếu nhóm muốn đổi món.
- Plats vérifiés — Hủ tiếu 2 tô Đặc biệt : Xương + Tái + Bò viên + Sủi cảo · Hủ tiếu 2 tô Xương · Hủ tiếu nước
- Réserves — Aucune réserve formulée
- Informations à vérifier — Độ yên tĩnh · Mức độ phù hợp cho gia đình và chỗ cho 6 người · Máy lạnh
- Critères non satisfaits — Aucun critère déclaré non satisfait

</details>

## Environnement de test

La route de qualification retirée a brièvement reçu une liste fermée de 14 requêtes et a été refermée. Sa réponse HTTP 410 a été vérifiée après restauration. Les versions et empreintes des moteurs quotidiens et de recherche en production ont été contrôlées après la campagne. Les 14 envois ont été comptabilisés sans relance.

[Données et mesures détaillées au format JSON](campagne-terra-medium.json)
