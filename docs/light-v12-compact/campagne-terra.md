# Light V12 · Campagne Terra sur trois recherches figées

Le benchmark compare le format V5 et le format compact avec GPT-6.1 Terra. Les réserves reproduites sont des sorties de test. Les observations HOME Reviews reflètent les avis analysés à la date des rapports.

## Protocole

- Catalogue figé de 77 restaurants et 1 665 entrées de référentiel. Observation du 30 novembre 2026 à 17 h 02, heure locale. SHA-256 5539934047524d6ffac088ceb738c89e704e105a6de6d9503a590b97fd2f7647.
- Trois recherches en vietnamien pour deux personnes à Nha Trang. Même point GPS de test et même visite de référence le 2 décembre 2026 à 19 h 29, heure du Vietnam.
- 20 candidats par recherche. Même ordre, mêmes rapports, mêmes critères, même prompt et même schéma pour les quatre variantes. Le format compact conserve les observations positives et négatives et arrondit les scores transmis à deux décimales.
- A utilise le format V5 et le niveau High. B, C et D utilisent le même corps compact avec les niveaux High, Medium et Low.
- Service Standard, fenêtre de cache de 30 minutes et plafond commun de 6 000 tokens de sortie. Les appels sont séquentiels et sans relance.
- Le temps IA couvre l’échange HTTP avec OpenAI et la lecture de la réponse. Le temps serveur couvre le contrôle d’accès, la réservation, l’appel IA et l’écriture du reçu. Le catalogue et la présélection sont figés à l’avance. La latence mesurée correspond à l’environnement de test.
- Le coût est estimé d’après les usages OpenAI, avec lecture et écriture du cache séparées. Les tokens de raisonnement sont inclus dans la sortie. La facture par appel est indisponible. [Tarifs et niveaux de raisonnement](https://developers.openai.com/api/docs/models/gpt-6.1-terra).

## Mesures agrégées

| Configuration | Réponses valides | IA moy. (s) | Serveur moy. (s) | Entrée | Entrée lue en cache | Sortie | Raisonnement | Total USD | Moyenne USD |
|---|---|---|---|---|---|---|---|---|---|
| V5 · High | 3/3 | 51,361 | 51,672 | 85 309 | 0 | 6 017 | 3 235 | 0,136719 | 0,045573 |
| Compact · High | 3/3 | 57,581 | 58,386 | 63 858 | 0 | 6 541 | 3 774 | 0,11252525 | 0,03750842 |
| Compact · Medium | 3/3 | 28,651 | 28,984 | 63 858 | 0 | 3 303 | 808 | 0,09633525 | 0,03211175 |
| Compact · Low | 3/3 | 21,316 | 21,849 | 63 858 | 0 | 2 362 | 176 | 0,09163025 | 0,03054342 |
| Campagne | 12/12 | 39,727 | 40,223 | 276 883 | 0 | 18 223 | 7 993 | 0,43720975 | 0,03643415 |

Le budget autorisé est de 1 USD. La réserve prévisionnelle était de 0,731695 USD. Les 12 tentatives ont suivi l’ordre A1, A2, A3, B1, C1, D1, C2, D2, B2, D3, B3, C3.

| Configuration face à A | Réduction entrée | Réduction sortie | Réduction raisonnement | Réduction IA | Réduction serveur | Réduction coût |
|---|---|---|---|---|---|---|
| Compact · High | 25,15 % | -8,71 % | -16,66 % | -12,11 % | -12,99 % | 17,70 % |
| Compact · Medium | 25,15 % | 45,11 % | 75,02 % | 44,22 % | 43,91 % | 29,54 % |
| Compact · Low | 25,15 % | 60,74 % | 94,56 % | 58,50 % | 57,72 % | 32,98 % |

Une réduction négative correspond à une hausse.

## Évaluation comparative

Les 12 sorties passent la validation du moteur. Les listes contiennent 10 restaurants distincts chacune et suivent les répartitions préparées de 7 + 3, 6 + 4 et 3 + 7. Les trois premières adresses sont les mêmes par scénario, avec des changements d’ordre sur Bánh mì et Pizza. Les alternatives varient davantage.

À niveau High, le format compact réduit les tokens entrants de 25,15 % et le coût estimé de 17,70 %. La durée IA moyenne augmente de 12,11 %. Le résultat Pizza contribue fortement à cette hausse, avec 1 280 tokens de raisonnement en Compact High et 516 en V5 High.

Parmi les trois variantes compactes, Medium produit des réserves pour 24 restaurants sur 30 et Low pour 21 sur 30. Medium distingue souvent mieux les observations, le caractère isolé ou récurrent et l’absence d’information. Low conserve plusieurs alertes importantes avec des justifications plus brèves. Les chiffres mesurent le texte renvoyé. Le poids de chaque observation dans le classement reste inconnu.

Le cache OpenAI ne rapporte aucune lecture sur la campagne. Les différences de coût observées proviennent du volume en entrée et en sortie. La durée serveur moyenne de Medium est de 28,98 s et celle de Low de 21,85 s. La couverture des réserves et la vitesse éclairent deux aspects de la décision.

La vérification automatique contrôle les identifiants, les doublons, l’appartenance au bon groupe et la répartition. L’évaluation qualitative compare les premières places, les alternatives, les exemples de menus et des réserves avec les données figées. Une simple mention dans un avis reste une observation attribuée.

Les explications contiennent souvent des distances, scores ou horaires calculés qui seraient déjà visibles dans l’interface. Leur répétition varie selon la réponse. Le prompt est commun aux quatre configurations et cette campagne n’isole aucune modification de style.

Une seule mesure par cellule et trois demandes courtes ne permettent pas d’isoler la variance des classements ni de conclure pour des demandes complexes. Les cas d’horaires inconnus et de critères obligatoires n’étaient pas représentés dans ces trois listes.

## Hải sản tươi

20 candidats, 18 rapports et une répartition cible de 7 choix principaux et 3 alternatives. Préparation locale mesurée à 333,3 ms.

| Appel | Principaux + alternatives | IA (s) | Serveur (s) | Entrée | Lecture cache | Sortie | Raisonnement | Coût USD | Restaurants avec réserve |
|---|---|---|---|---|---|---|---|---|---|
| A1 · V5 · High | 7 + 3 | 60,772 | 61,118 | 28 053 | 0 | 2 322 | 1 451 | 0,0466755 | 8 |
| B1 · Compact · High | 7 + 3 | 63,523 | 63,787 | 20 983 | 0 | 2 222 | 1 295 | 0,037338 | 8 |
| C1 · Compact · Medium | 7 + 3 | 29,003 | 29,305 | 20 983 | 0 | 1 125 | 307 | 0,031853 | 8 |
| D1 · Compact · Low | 7 + 3 | 23,898 | 24,522 | 20 983 | 0 | 835 | 114 | 0,030403 | 7 |

| Comparaison avec A | Réduction entrée | Réduction temps IA | Réduction temps serveur | Réduction coût | Principaux communs | Alternatives communes |
|---|---|---|---|---|---|---|
| B | 25,20 % | -4,53 % | -4,37 % | 20,01 % | 7 | 2 |
| C | 25,20 % | 52,28 % | 52,05 % | 31,76 % | 6 | 2 |
| D | 25,20 % | 60,68 % | 59,88 % | 34,86 % | 7 | 2 |

Les quatre variantes mettent Mai Hương, Shabu Ssam et K.HOUSE en tête, dans cet ordre. Les raisons citent des éléments concrets du catalogue. Du point de vue du besoin exprimé, le choix de Mai Hương a un appui direct dans des remarques sur la fraîcheur des fruits de mer. L’IA présente la remarque sur le saumon congelé comme un témoignage dans A1 et B1.

Le format compact garde les signaux sensibles. Les quatre réponses attribuent l’incident du ramen à un client et distinguent les signalements liés aux calamars de I Restaurant. A1 place I Restaurant 4e, B1 le place 7e et formule les réserves avec davantage de contexte. C1 et D1 le placent 4e. Ce changement de rang ne suffit pas à établir le poids donné à ces réserves.

C1 remplace A Phát par Mắm et indique que la fraîcheur des plats de ce dernier reste inconnue. Les trois sorties compactes remplacent MaXi’s par Barrique dans les alternatives, en présentant clairement cette adresse comme une expérience française distincte. B1 et C1 conservent des réserves pour Green Home que A1 et D1 omettent. La formulation B1 selon laquelle Shabu Ssam serait l’option grillée la plus proche dépend d’une catégorie de comparaison non définie dans les données.

| Rang | A1 · V5 · High | B1 · Compact · High | C1 · Compact · Medium | D1 · Compact · Low |
|---|---|---|---|---|
| 1 | Mai Hương Restaurant - Nha Trang | Mai Hương Restaurant - Nha Trang | Mai Hương Restaurant - Nha Trang | Mai Hương Restaurant - Nha Trang |
| 2 | Shabu Ssam BBQ Restaurant | Shabu Ssam BBQ Restaurant | Shabu Ssam BBQ Restaurant | Shabu Ssam BBQ Restaurant |
| 3 | K.HOUSE Restaurant | K.HOUSE Restaurant | K.HOUSE Restaurant | K.HOUSE Restaurant |
| 4 | I Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant | I Restaurant | I Restaurant |
| 5 | Tiệm Phở Khói - Steamy Pho Restaurant | TITO restaurant | TITO restaurant | Tiệm Phở Khói - Steamy Pho Restaurant |
| 6 | TITO restaurant | A Phát Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant | TITO restaurant |
| 7 | A Phát Restaurant | I Restaurant | Mắm Restaurant - Hidden Vietnamese Flavors | A Phát Restaurant |
| 8 | Nhà hàng Green Home · alternative | Nhà hàng Green Home · alternative | Nhà hàng Green Home · alternative | Nhà hàng Green Home · alternative |
| 9 | Goen Restaurant · alternative | Goen Restaurant · alternative | Goen Restaurant · alternative | Goen Restaurant · alternative |
| 10 | MaXi's · alternative | Barrique Nha Trang · alternative | Barrique Nha Trang · alternative | Barrique Nha Trang · alternative |

### A1 · V5 · High

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Mai Hương Restaurant - Nha Trang | Mai Hương Restaurant - Nha Trang chuyên hải sản; khách khen hải sản tươi và tôm sú. Cách khoảng 1,23 km, lịch ghi đang mở. | Một khách cho rằng sashimi dùng cá hồi đông lạnh. | Độ tươi và các món có sẵn tối nay chưa được xác nhận. | — |
| 2 | Principal | Shabu Ssam BBQ Restaurant | Shabu Ssam BBQ Restaurant có combo thịt và hải sản; khách khen set tươi ngon. Cách khoảng 0,72 km, phù hợp đổi vị với đồ nướng. | Một khách phản ánh có tóc trong ramen. | Độ tươi và món có sẵn tối nay chưa được xác nhận. | — |
| 3 | Principal | K.HOUSE Restaurant | K.HOUSE Restaurant có bít tết cá ngừ, bạch tuộc và tôm hùm đút lò; cá ngừ được khách khen. Quán cách khoảng 1,63 km và có cảnh biển. | Một khách phản ánh nhiều món bị giao sai hoặc không được mang ra. | Chưa có xác nhận về độ tươi của hải sản hiện tại. | — |
| 4 | Principal | I Restaurant | I Restaurant chuyên hải sản, cách khoảng 0,59 km; một khách khen hàu tươi, mập. | Hai khách riêng biệt phản ánh mực chưa làm sạch; cũng có phản ánh cá hồi chưa chín kỹ và trai còn sống. | Độ tươi và tình trạng món tối nay chưa được xác nhận. | — |
| 5 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant có hàu nướng, mực hấp và mực nướng trong thực đơn, cách khoảng 0,71 km; lịch ghi đang mở. | — | Chưa có điểm hoặc nhận xét HOME Reviews được cung cấp; độ tươi của hải sản chưa được xác nhận. | — |
| 6 | Principal | TITO restaurant | TITO restaurant cách khoảng 0,68 km, có mì Ý hải sản và cá chiên khoai tây; khách khen hương vị món ăn. | Một khách cho biết mì Ý cua mang về không có cua. | Chưa có nhận xét xác nhận độ tươi của hải sản. | — |
| 7 | Principal | A Phát Restaurant | A Phát Restaurant có lẩu cá mú sống và nhiều món cá trong thực đơn; khách khen hương vị món ăn. Quán cách khoảng 3,55 km. | Có nhiều phản ánh riêng biệt về việc chờ món lâu. | Chưa xác nhận được độ tươi và tình trạng món cá hiện tại. | — |
| 8 | Alternative | Nhà hàng Green Home | Nhà hàng Green Home là lựa chọn bổ sung cho bữa tối hai người với không gian ấm cúng, sân thượng và phục vụ được khen chu đáo; cách khoảng 0,50 km. | — | — | — |
| 9 | Alternative | Goen Restaurant | Goen Restaurant là phương án đổi vị Nhật–Hàn, được khen về trình bày và không gian sạch, riêng tư; cách khoảng 0,59 km. | Hai khách nhận xét xiên nướng mặn. | — | — |
| 10 | Alternative | MaXi's | MaXi's bổ sung lựa chọn món Âu với pizza và bít tết, không gian ấm cúng và phục vụ chu đáo; cách khoảng 1,23 km. | Một khách thấy T-bone tái hơn mức đã gọi, dù người ăn vẫn hài lòng. | — | — |

### B1 · Compact · High

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Mai Hương Restaurant - Nha Trang | Chuyên hải sản, có nhiều lựa chọn cho hai người; khách khen hải sản tươi và tôm sú mọng nước. Cách khoảng 1,2 km. | Có khách không hài lòng với hải sản; một khách cho rằng sashimi dùng cá hồi đông lạnh. | — | — |
| 2 | Principal | Shabu Ssam BBQ Restaurant | Lựa chọn nướng gần nhất trong nhóm chính, cách khoảng 0,7 km; khách khen set thịt và hải sản tươi ngon. | Một khách phản ánh có tóc trong ramen; đây là phản ánh riêng lẻ. | — | — |
| 3 | Principal | K.HOUSE Restaurant | Có bít tết cá ngừ, bạch tuộc và tôm hùm; bít tết cá ngừ được khách khen. Quán cách khoảng 1,6 km. | Một khách không khuyên dùng món mì bò kèm sò được bán như súp hải sản; cũng có phản ánh giao sai hoặc thiếu món. | Chưa có nhận xét cụ thể xác nhận độ tươi của hải sản. | — |
| 4 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Có hàu nướng, mực hấp và nhiều món tôm, phù hợp nếu hai người muốn chọn nhiều loại hải sản; cách khoảng 0,7 km. | — | Chưa có điểm HOME Reviews hoặc quan sát đánh giá về độ tươi. | — |
| 5 | Principal | TITO restaurant | Có cá chiên khoai tây, mì Ý hải sản và các món cá hồi; cá chiên khoai tây được khách khen. Cách khoảng 0,7 km. | Một khách phản ánh phần mì Ý cua mang về không có cua; có thêm ý kiến về bàn ghế bất tiện và phòng nóng. | Chưa có nhận xét cụ thể xác nhận độ tươi của hải sản. | — |
| 6 | Principal | A Phát Restaurant | Có lẩu cá mú sống và nhiều món cá, tôm kiểu Việt; khách nhìn chung khen hương vị món ăn. | Xa hơn các lựa chọn trên, khoảng 3,6 km; có nhiều phản ánh chờ món lâu và một khách báo món thịt chưa chín. | Chưa có nhận xét cụ thể xác nhận độ tươi của hải sản khi phục vụ. | — |
| 7 | Principal | I Restaurant | Chuyên hải sản, cách khoảng 0,6 km; một khách khen hàu nướng tươi và mập. | Hai khách riêng biệt phản ánh mực chưa làm sạch; một khách khác báo trai còn sống. Các phản ánh này cần được kiểm tra. · Một khách cho rằng gỏi cá ngừ dùng cá hộp nhưng thực đơn không nói rõ. | — | — |
| 8 | Alternative | Nhà hàng Green Home | Phương án bổ sung với thực đơn đa dạng, không gian ấm cúng và phục vụ được khen; cách khoảng 0,5 km. | Một khách chê cá ngừ khô; khách khác thấy phần hải sản trong mì pesto nhạt và thiếu mọng nước. | — | — |
| 9 | Alternative | Goen Restaurant | Đổi trải nghiệm sang món Nhật–Hàn, với không gian sạch và có cảm giác riêng tư cho hai người; cách khoảng 0,6 km. | Một khách không khuyên gọi sashimi thập cẩm; có khách nhận xét xiên nướng mặn. | Chưa có nhận xét cụ thể xác nhận độ tươi của hải sản. | — |
| 10 | Alternative | Barrique Nha Trang | Phương án bổ sung cho bữa tối kiểu Pháp: món ăn được khen chỉn chu, không gian ấm cúng và thuận tiện trò chuyện; cách khoảng 0,7 km. | — | Chưa có nhận xét cụ thể xác nhận độ tươi của hải sản. | — |

### C1 · Compact · Medium

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Mai Hương Restaurant - Nha Trang | Chuyên hải sản, thực đơn phong phú và có khách khen hải sản tươi; cách khoảng 1,2 km. | Một số khách không hài lòng với hải sản hoặc sashimi; một khách thấy nhạc quá lớn. | — | — |
| 2 | Principal | Shabu Ssam BBQ Restaurant | Gần khoảng 0,7 km; có combo thịt và hải sản, được khách khen tươi ngon và phục vụ chu đáo. | Một khách phản ánh có tóc trong ramen; đây là phản ánh riêng lẻ. | — | — |
| 3 | Principal | K.HOUSE Restaurant | Có nhiều món hải sản, trong đó bít tết cá ngừ được khách khen; không gian sát biển phù hợp bữa ăn hai người. | Có phản ánh riêng về chờ hoặc thiếu món và nhạc lớn. | Chưa có đủ nhận xét cụ thể về độ tươi của hải sản. | — |
| 4 | Principal | I Restaurant | Chuyên hải sản, cách khoảng 0,6 km; một khách khen hàu tươi và mập. | Hai khách riêng biệt phản ánh mực chưa làm sạch; cũng có phản ánh cá hồi chưa chín kỹ và trai còn sống. Các phản ánh này cần được xác minh. | — | — |
| 5 | Principal | TITO restaurant | Gần khoảng 0,7 km, có nhiều lựa chọn cá, tôm và mì Ý hải sản; cá chiên khoai tây được khách khen. | Một khách phản ánh mì Ý cua mang về không có cua; cũng có phản ánh chờ món và bàn ghế bất tiện. | Chưa có đủ nhận xét cụ thể về độ tươi của hải sản. | — |
| 6 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Gần khoảng 0,7 km; ngoài phở, thực đơn có hàu nướng, mực hấp và các món tôm. | — | Chưa có điểm HOME Reviews hoặc nhận xét về độ tươi trong dữ liệu cung cấp. | — |
| 7 | Principal | Mắm Restaurant - Hidden Vietnamese Flavors | Cách khoảng 0,6 km, phù hợp nếu hai bạn muốn món Việt với lựa chọn như gỏi cá và mì xào hải sản. | Có khách phản ánh chờ lâu hoặc sót món; chất lượng và khẩu vị được nhận xét không đồng đều. | Chưa có đủ nhận xét cụ thể về độ tươi của hải sản. | — |
| 8 | Alternative | Nhà hàng Green Home | Phương án bổ sung với thực đơn đa dạng, cách khoảng 0,5 km; khách khen món ăn trình bày đẹp và phục vụ chu đáo. | Có phản ánh riêng lẻ về mùi thuốc lá và việc nhân viên hỏi dọn bàn khi khách còn ăn. | — | — |
| 9 | Alternative | Goen Restaurant | Phương án đổi vị Nhật–Hàn, gần khoảng 0,6 km; khách khen không gian sạch, riêng tư và món ăn trình bày đẹp. | Một số khách thấy món mặn; một khách phản ánh phải chờ và nhắc lại yêu cầu. | — | — |
| 10 | Alternative | Barrique Nha Trang | Phương án bổ sung cho bữa tối kiểu Pháp, cách khoảng 0,7 km; món ăn và không gian thanh lịch được khách đánh giá cao. | — | — | — |

### D1 · Compact · Low

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Mai Hương Restaurant - Nha Trang | Chuyên hải sản, thực đơn đa dạng và có khách khen hải sản tươi; cách khoảng 1,2 km. | Một số khách chưa hài lòng với hải sản hoặc sashimi cá hồi. | — | — |
| 2 | Principal | Shabu Ssam BBQ Restaurant | Gần khoảng 0,7 km, có combo thịt và hải sản được khách khen tươi ngon; phục vụ nhìn chung được đánh giá cao. | Một khách phản ánh có tóc trong món ramen. | — | — |
| 3 | Principal | K.HOUSE Restaurant | Có nhiều món hải sản, từ bít tết cá ngừ đến tôm hùm; cá ngừ được khách khen. | Có khách phản ánh giao sai hoặc thiếu món. | Chưa có nhận xét rõ về độ tươi của hải sản. | — |
| 4 | Principal | I Restaurant | Chuyên hải sản, gần khoảng 0,6 km; một khách khen hàu tươi và mập. | Hai khách riêng biệt phản ánh mực chưa được làm sạch; cũng có phản ánh riêng về cá hồi và trai chưa chín kỹ. | — | — |
| 5 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Gần khoảng 0,7 km, có hàu nướng, mực hấp và nhiều món tôm cho bữa tối hai người. | — | Chưa có điểm HOME Reviews hoặc nhận xét về độ tươi của hải sản. | — |
| 6 | Principal | TITO restaurant | Gần khoảng 0,7 km, có tôm dừa, cá và mì Ý hải sản; chất lượng món ăn đạt 5,52/6. | Một khách phản ánh mì Ý cua mang về không có cua. | Chưa có nhận xét rõ về độ tươi của hải sản. | — |
| 7 | Principal | A Phát Restaurant | Có nhiều món cá và tôm, không gian được khen rộng và sạch; cách khoảng 3,6 km. | Có nhiều phản ánh riêng biệt về thời gian chờ món. | Chưa có nhận xét rõ về độ tươi của hải sản. | — |
| 8 | Alternative | Nhà hàng Green Home | Phương án bổ sung gần khoảng 0,5 km, với không gian ấm cúng và các món như bít tết, gà áp chảo; phục vụ được khen chu đáo. | — | — | — |
| 9 | Alternative | Goen Restaurant | Đổi vị với món Nhật–Hàn trong không gian được khen sạch và riêng tư, cách khoảng 0,6 km. | Có khách nhận xét xiên nướng mặn. | — | — |
| 10 | Alternative | Barrique Nha Trang | Một lựa chọn bổ sung theo phong cách Pháp, được khen chế biến chỉn chu và có không gian thanh lịch để trò chuyện; cách khoảng 0,7 km. | — | — | — |

## Bánh mì

20 candidats, 17 rapports et une répartition cible de 6 choix principaux et 4 alternatives. Préparation locale mesurée à 232,4 ms.

| Appel | Principaux + alternatives | IA (s) | Serveur (s) | Entrée | Lecture cache | Sortie | Raisonnement | Coût USD | Restaurants avec réserve |
|---|---|---|---|---|---|---|---|---|---|
| A2 · V5 · High | 6 + 4 | 59,916 | 60,218 | 26 824 | 0 | 2 375 | 1 268 | 0,04540425 | 4 |
| B2 · Compact · High | 6 + 4 | 54,937 | 55,508 | 19 896 | 0 | 2 214 | 1 199 | 0,03593925 | 5 |
| C2 · Compact · Medium | 6 + 4 | 27,041 | 27,414 | 19 896 | 0 | 1 046 | 248 | 0,03009925 | 7 |
| D2 · Compact · Low | 6 + 4 | 19,378 | 19,754 | 19 896 | 0 | 795 | 62 | 0,02884425 | 6 |

| Comparaison avec A | Réduction entrée | Réduction temps IA | Réduction temps serveur | Réduction coût | Principaux communs | Alternatives communes |
|---|---|---|---|---|---|---|
| B | 25,83 % | 8,31 % | 7,82 % | 20,85 % | 6 | 4 |
| C | 25,83 % | 54,87 % | 54,48 % | 33,71 % | 6 | 3 |
| D | 25,83 % | 67,66 % | 67,20 % | 36,47 % | 6 | 4 |

Les trois variantes compactes placent Bún Chả Cô et Bún Cá Nguyên Loan aux deux premiers rangs, devant Little Corner. Leur justification cite des variantes précises de bánh mì, dont bò tái, bánh mì chảo et xíu mại. A2 privilégie Little Corner. Les quatre réponses gardent les mêmes six principaux.

Le moteur classe aussi comme principales des adresses qui documentent du pain d’accompagnement, comme I Restaurant, Tiệm Phở Khói et Phuc An Hill. Medium et Low distinguent explicitement le pain servi en accompagnement d’un bánh mì garni dans au moins une des sorties. Cette nuance concerne le sens de la demande et la qualification de la présélection commune, et dépasse le seul format compact.

A2, B2 et D2 retiennent les mêmes quatre alternatives, avec des ordres différents. C2 remplace Green Home par Stockholm Bistro et précise la présence de croissant sandwich. OPTIMIST et MaXi’s sont des alternatives proches du besoin, tandis que Kerala propose un changement de cuisine clairement indiqué.

Le signal isolé de symptômes après un repas à Little Corner est attribué et nuancé dans les quatre versions. Les réserves de C2 sur OPTIMIST distinguent l’incident rapporté et la température du sandwich. D2 ne reprend que le premier incident. L’observation sur les heures de Little Corner dans C2 est décrite au passé et ne doit pas devenir un statut d’ouverture en temps réel.

| Rang | A2 · V5 · High | B2 · Compact · High | C2 · Compact · Medium | D2 · Compact · Low |
|---|---|---|---|---|
| 1 | Little Corner Restaurant | Bún Chả Cô [person redacted] | Bún Chả Cô [person redacted] | Bún Chả Cô [person redacted] |
| 2 | Bún Chả Cô [person redacted] | Bún Cá Nguyên Loan | Bún Cá Nguyên Loan | Bún Cá Nguyên Loan |
| 3 | Bún Cá Nguyên Loan | Little Corner Restaurant | Little Corner Restaurant | Little Corner Restaurant |
| 4 | Phuc An Hill - Restaurant | Phuc An Hill - Restaurant | I Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant |
| 5 | Tiệm Phở Khói - Steamy Pho Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant | Phuc An Hill - Restaurant | Phuc An Hill - Restaurant |
| 6 | I Restaurant | I Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant | I Restaurant |
| 7 | MaXi's · alternative | OPTIMIST Casual Cafe · alternative | MaXi's · alternative | OPTIMIST Casual Cafe · alternative |
| 8 | OPTIMIST Casual Cafe · alternative | MaXi's · alternative | OPTIMIST Casual Cafe · alternative | MaXi's · alternative |
| 9 | Kerala Palace Authentic Indian Restaurant · alternative | Nhà hàng Green Home · alternative | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang · alternative | Kerala Palace Authentic Indian Restaurant · alternative |
| 10 | Nhà hàng Green Home · alternative | Kerala Palace Authentic Indian Restaurant · alternative | Kerala Palace Authentic Indian Restaurant · alternative | Nhà hàng Green Home · alternative |

### A2 · V5 · High

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Little Corner Restaurant | Little Corner Restaurant có bánh mì heo hoặc gà nướng, gần khoảng 0,79 km; món ăn nhìn chung được đánh giá tích cực. | Nhiều khách phản ánh chờ món lâu. · Một khách báo vợ bị sốt và triệu chứng tiêu hóa sau cơm tôm; chưa xác định nguyên nhân. | Chưa rõ món còn tại thời điểm đến. | — |
| 2 | Principal | Bún Chả Cô [person redacted] | Bún Chả Cô [person redacted] có bánh mì bò tái, bánh mì chảo và bánh mì ốp la–pate; cách khoảng 1,63 km. | — | Chưa có đánh giá HOME Reviews hoặc thông tin chỗ ngồi. · Chưa rõ món còn tại thời điểm đến. | — |
| 3 | Principal | Bún Cá Nguyên Loan | Bún Cá Nguyên Loan có bánh mì xíu mại và chỉ cách khoảng 0,60 km. | — | Chưa có đánh giá HOME Reviews hoặc thông tin chỗ ngồi. · Chưa rõ món còn tại thời điểm đến. | — |
| 4 | Principal | Phuc An Hill - Restaurant | Phuc An Hill - Restaurant có gân hầm tiêu xanh ăn kèm bánh mì, phù hợp nếu hai bạn muốn một bữa đầy đặn hơn. | Nhiều khách phản ánh đợi món lâu; một khách báo có kiến trong món ăn. | Chưa rõ món còn tại thời điểm đến. | — |
| 5 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant có bánh mì bơ tỏi, cách khoảng 0,71 km; đây là lựa chọn bánh mì ăn kèm tại quán phở. | — | Chưa có điểm hoặc nhận xét HOME Reviews được cung cấp. · Chưa rõ món còn tại thời điểm đến. | — |
| 6 | Principal | I Restaurant | I Restaurant có bánh mì trong thực đơn và nhiều món hải sản cho hai bạn gọi thêm; cách khoảng 0,59 km. | Một khách phản ánh bánh mì không tươi. · Hai khách phản ánh mực chưa làm sạch; cũng có phản ánh riêng về hải sản chưa chín cần kiểm tra. | Chưa rõ món còn tại thời điểm đến. | — |
| 7 | Alternative | MaXi's | MaXi's là lựa chọn đổi vị với steak sandwich hoặc tuna sandwich; món Âu và phục vụ được khách khen. | — | Chưa xác nhận có bánh mì Việt Nam hoặc món còn tại thời điểm đến. | — |
| 8 | Alternative | OPTIMIST Casual Cafe | OPTIMIST Casual Cafe là phương án sandwich kiểu Âu, với lựa chọn gà, cá ngừ hoặc thịt trâu; cách khoảng 0,46 km. | Một khách báo có tóc trong thức ăn và mảnh nhựa trong cà phê. · Một khách khác phản ánh sandwich thịt trâu rất nguội. | Chưa xác nhận có bánh mì Việt Nam hoặc món còn tại thời điểm đến. | — |
| 9 | Alternative | Kerala Palace Authentic Indian Restaurant | Kerala Palace Authentic Indian Restaurant là lựa chọn đổi sang món Ấn: hai bạn có thể thử naan cùng cà ri; quán cách khoảng 0,32 km. | — | Chưa xác nhận có bánh mì Việt Nam hoặc món còn tại thời điểm đến. | — |
| 10 | Alternative | Nhà hàng Green Home | Nhà hàng Green Home là phương án đổi vị với tartine tỏi cà chua và các món hải sản; khách khen phục vụ và không gian ấm cúng. | — | Chưa xác nhận có bánh mì Việt Nam hoặc món còn tại thời điểm đến. | — |

### B2 · Compact · High

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Bún Chả Cô [person redacted] | Có bánh mì bò tái, bánh mì chảo và bánh mì ốp la - pate; cách khoảng 1,6 km. | — | Chưa có điểm HOME Reviews và thông tin về chỗ ngồi cho hai người. | — |
| 2 | Principal | Bún Cá Nguyên Loan | Có bánh mì xíu mại, gần bạn khoảng 0,6 km. | — | Chưa có điểm HOME Reviews và thông tin về chỗ ngồi cho hai người. | — |
| 3 | Principal | Little Corner Restaurant | Có bánh mì heo hoặc gà nướng, cách khoảng 0,8 km; điểm chất lượng HOME Reviews là 5,11/6. | Nhiều khách phản ánh chờ món lâu. · Một khách báo vợ có triệu chứng tiêu hóa và sốt sau bữa ăn; chưa xác định được nguyên nhân. | — | — |
| 4 | Principal | Phuc An Hill - Restaurant | Có gân hầm tiêu xanh ăn kèm bánh mì, phù hợp nếu hai bạn muốn một món ăn no hơn; cách khoảng 4,1 km. | Nhiều khách phản ánh chờ món lâu; một khách báo có kiến trong món ăn. | — | — |
| 5 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Có bánh mì bơ tỏi bên cạnh các món phở; cách khoảng 0,7 km. | — | Chưa có điểm hoặc nhận xét HOME Reviews trong dữ liệu. | — |
| 6 | Principal | I Restaurant | Thực đơn có bánh mì; nhà hàng cách khoảng 0,6 km và có điểm tổng thể 4,96/6. | Một khách phản ánh bánh mì không tươi. Có các phản ánh riêng về mực chưa làm sạch và hải sản chưa chín, cần được xác minh. | — | — |
| 7 | Alternative | OPTIMIST Casual Cafe | Một lựa chọn bổ sung gần gũi với sở thích dùng bánh: quán chuyên sandwich, có nhân gà, vịt và cá ngừ; cách khoảng 0,5 km. | Một khách báo có tóc trong thức ăn và mảnh nhựa trong cà phê. | Chưa rõ có bánh mì kẹp kiểu Việt Nam. | — |
| 8 | Alternative | MaXi's | Lựa chọn bổ sung kiểu Âu với steak sandwich, club sandwich và pizza; điểm tổng thể 5,55/6, cách khoảng 1,2 km. | — | Chưa rõ có bánh mì kẹp kiểu Việt Nam. | — |
| 9 | Alternative | Nhà hàng Green Home | Lựa chọn bổ sung với tartine tỏi cà chua hoặc cá hồi hun khói, cùng các món hải sản; điểm tổng thể 5,56/6, cách khoảng 0,5 km. | — | Chưa rõ có bánh mì kẹp kiểu Việt Nam. | — |
| 10 | Alternative | Kerala Palace Authentic Indian Restaurant | Đổi vị với bánh naan ăn cùng cà ri Ấn Độ; cách khoảng 0,3 km và có điểm chất lượng 5,75/6. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa rõ có bánh mì kẹp kiểu Việt Nam. | — |

### C2 · Compact · Medium

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Bún Chả Cô [person redacted] | Có bánh mì bò tái, bánh mì chảo và bánh mì ốp la–pate; cách khoảng 1,6 km. | — | Chưa có điểm hoặc nhận xét HOME Reviews. | — |
| 2 | Principal | Bún Cá Nguyên Loan | Có bánh mì xíu mại, cách khoảng 0,6 km; quán còn chuyên bún cá nếu hai bạn muốn gọi thêm món khác. | — | Chưa có điểm hoặc nhận xét HOME Reviews. | — |
| 3 | Principal | Little Corner Restaurant | Có bánh mì heo hoặc gà nướng; cách khoảng 0,8 km. Điểm chất lượng HOME Reviews đạt 5,11/6. | Nhiều khách phản ánh chờ món lâu; một khách từng thấy giờ mở cửa không khớp thông tin công bố. · Một khách báo triệu chứng tiêu hóa kèm sốt sau khi ăn cơm tôm; báo cáo chưa xác định được nguyên nhân. | — | — |
| 4 | Principal | I Restaurant | Thực đơn ghi bánh mì, cách khoảng 0,6 km; nhà hàng được khách ghi nhận có phục vụ nhóm. | Thực đơn chỉ ghi bánh mì, không cho biết có nhân; một khách từng phản ánh bánh mì không tươi. · Báo cáo ghi nhận phản ánh riêng về mực chưa làm sạch và hải sản chưa chín kỹ. | — | — |
| 5 | Principal | Phuc An Hill - Restaurant | Có gân hầm tiêu xanh ăn kèm bánh mì, phù hợp nếu hai bạn muốn một món ăn kèm thay vì bánh mì có nhân. | Nhiều khách phản ánh chờ món lâu; một khách báo có kiến trong đồ ăn. · Cách khoảng 4,1 km. | — | — |
| 6 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Có bánh mì bơ tỏi và phở, là lựa chọn gần khoảng 0,7 km nếu hai bạn muốn ăn bánh mì kèm món khác. | — | Chưa có điểm hoặc nhận xét HOME Reviews. | — |
| 7 | Alternative | MaXi's | Trải nghiệm bổ sung với sandwich kiểu Âu, gồm steak sandwich và club sandwich; điểm chất lượng 5,67/6, cách khoảng 1,2 km. | Một khách phản ánh bít tết T-bone tái hơn mức đã gọi. | — | — |
| 8 | Alternative | OPTIMIST Casual Cafe | Quán chuyên sandwich kiểu Âu với lựa chọn gà, cá ngừ hoặc vịt; cách khoảng 0,5 km. | Một khách báo có tóc trong thức ăn và mảnh nhựa trong cà phê; đây là phản ánh riêng lẻ cần lưu ý. · Có khách phản ánh bánh mì thịt trâu rất nguội. | — | — |
| 9 | Alternative | Stockholm Bistro & Co-working \| Coworking Space in Nha Trang | Một trải nghiệm khác với croissant sandwich và các món kiểu Âu, cách khoảng 0,5 km. | Một số khách phản ánh chờ lâu hoặc hai món cùng bàn ra cách nhau đáng kể. | — | — |
| 10 | Alternative | Kerala Palace Authentic Indian Restaurant | Đổi vị sang món Ấn với naan và cà ri; điểm chất lượng 5,75/6, cách khoảng 0,3 km. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | — | — |

### D2 · Compact · Low

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Bún Chả Cô [person redacted] | Có nhiều lựa chọn bánh mì như bò tái, bánh mì chảo và ốp la–pate; cách 1,63 km và đang trong giờ mở cửa theo lịch. | — | Chưa có điểm hoặc nhận xét HOME Reviews. | — |
| 2 | Principal | Bún Cá Nguyên Loan | Có bánh mì xíu mại, gần khoảng 0,6 km và đang trong giờ mở cửa theo lịch. | — | Chưa có điểm hoặc nhận xét HOME Reviews. | — |
| 3 | Principal | Little Corner Restaurant | Có bánh mì heo hoặc gà nướng và bánh mì bơ tỏi; cách 0,79 km, điểm chất lượng 5,11/6. | Nhiều khách phản ánh chờ món lâu; một khách báo có triệu chứng tiêu hóa sau cơm tôm, chưa xác định được nguyên nhân. | — | — |
| 4 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Có bánh mì bơ tỏi, cách khoảng 0,7 km và đang trong giờ mở cửa theo lịch. | Quán chuyên phở; bánh mì bơ tỏi là lựa chọn khác với bánh mì nhân. | Chưa có điểm hoặc nhận xét HOME Reviews. | — |
| 5 | Principal | Phuc An Hill - Restaurant | Có gân hầm tiêu xanh ăn kèm bánh mì; cách 4,12 km và đang trong giờ mở cửa theo lịch. | Nhiều khách phản ánh chờ món lâu; một khách báo có kiến trong thức ăn. | — | — |
| 6 | Principal | I Restaurant | Thực đơn có bánh mì, nhà hàng cách khoảng 0,59 km và đang trong giờ mở cửa theo lịch. | Một khách chê bánh mì không tươi; có các phản ánh riêng về hải sản chưa làm sạch hoặc chưa chín kỹ. | Chưa rõ bánh mì được phục vụ theo kiểu nào. | — |
| 7 | Alternative | OPTIMIST Casual Cafe | Lựa chọn bổ sung gần đó với các loại sandwich kiểu Âu, phù hợp nếu hai bạn muốn đổi trải nghiệm; điểm chất lượng 5,48/6. | Một khách báo có tóc trong thức ăn và mảnh nhựa trong cà phê; đây là phản ánh riêng lẻ. | — | — |
| 8 | Alternative | MaXi's | Thay đổi sang bữa Âu với sandwich, pizza hoặc bít tết; điểm tổng thể 5,55/6, cách 1,23 km. | — | — | — |
| 9 | Alternative | Kerala Palace Authentic Indian Restaurant | Đổi vị với món Ấn, có naan và cà ri; cách 0,32 km, điểm chất lượng 5,75/6. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | — | — |
| 10 | Alternative | Nhà hàng Green Home | Lựa chọn bổ sung cho bữa tối với hải sản và món Âu, cách khoảng 0,5 km; điểm phục vụ 5,74/6. | — | — | — |

## Pizza

20 candidats, 20 rapports et une répartition cible de 3 choix principaux et 7 alternatives. Préparation locale mesurée à 222,2 ms.

| Appel | Principaux + alternatives | IA (s) | Serveur (s) | Entrée | Lecture cache | Sortie | Raisonnement | Coût USD | Restaurants avec réserve |
|---|---|---|---|---|---|---|---|---|---|
| A3 · V5 · High | 3 + 7 | 33,394 | 33,679 | 30 432 | 0 | 1 320 | 516 | 0,04463925 | 8 |
| B3 · Compact · High | 3 + 7 | 54,284 | 55,862 | 22 979 | 0 | 2 105 | 1 280 | 0,039248 | 8 |
| C3 · Compact · Medium | 3 + 7 | 29,908 | 30,232 | 22 979 | 0 | 1 132 | 253 | 0,034383 | 9 |
| D3 · Compact · Low | 3 + 7 | 20,671 | 21,271 | 22 979 | 0 | 732 | 0 | 0,032383 | 8 |

| Comparaison avec A | Réduction entrée | Réduction temps IA | Réduction temps serveur | Réduction coût | Principaux communs | Alternatives communes |
|---|---|---|---|---|---|---|
| B | 24,49 % | -62,56 % | -65,87 % | 12,08 % | 3 | 6 |
| C | 24,49 % | 10,44 % | 10,23 % | 22,98 % | 3 | 7 |
| D | 24,49 % | 38,10 % | 36,84 % | 27,46 % | 3 | 7 |

Les quatre réponses sélectionnent exactement les trois adresses documentées et placent MaXi’s en tête, avec des références de pizzas présentes à la carte. V5 classe Bottega 26 deuxième. Les variantes compactes classent K.HOUSE deuxième et Bottega 26 troisième. K.HOUSE a une carte pizza documentée et une meilleure note globale, tandis que Bottega 26 est spécialisé et plus proche. Les justifications éclairent les deux choix.

V5, Medium et Low proposent les mêmes sept alternatives dans un ordre différent. Compact High remplace Mai Hương par OPTIMIST. Ce dernier propose des sandwichs attestés par son menu, avec une réserve isolée correctement attribuée. High et Medium indiquent explicitement que l’offre de pizza est inconnue dans les alternatives. Low propose en alternatives des cuisines différentes, comme l’indien, le français et le japonais-coréen.

Les quatre réponses reprennent correctement l’avis isolé sur la pizza un peu salée de MaXi’s. B3, C3 et D3 signalent aussi les avis sur la pizza grasse ou peu garnie de sauce et l’attente chez Bottega. Medium conserve des réserves pour 9 restaurants sur 10. Son indication d’ouverture à 19 h 15 vient du créneau de 15 minutes encodé par le moteur. L’heure de référence de la campagne était 19 h 29 et Bottega était éligible à ces deux heures.

| Rang | A3 · V5 · High | B3 · Compact · High | C3 · Compact · Medium | D3 · Compact · Low |
|---|---|---|---|---|
| 1 | MaXi's | MaXi's | MaXi's | MaXi's |
| 2 | Bottega 26 | K.HOUSE Restaurant | K.HOUSE Restaurant | K.HOUSE Restaurant |
| 3 | K.HOUSE Restaurant | Bottega 26 | Bottega 26 | Bottega 26 |
| 4 | Nhà hàng Green Home · alternative | Nhà hàng Green Home · alternative | Barrique Nha Trang · alternative | Nhà hàng Green Home · alternative |
| 5 | Barrique Nha Trang · alternative | Barrique Nha Trang · alternative | TITO restaurant · alternative | Barrique Nha Trang · alternative |
| 6 | TITO restaurant · alternative | TITO restaurant · alternative | Nhà hàng Green Home · alternative | TITO restaurant · alternative |
| 7 | Kerala Palace Authentic Indian Restaurant · alternative | Goen Restaurant · alternative | Goen Restaurant · alternative | Goen Restaurant · alternative |
| 8 | Goen Restaurant · alternative | Kerala Palace Authentic Indian Restaurant · alternative | Kerala Palace Authentic Indian Restaurant · alternative | Kerala Palace Authentic Indian Restaurant · alternative |
| 9 | Shabu Ssam BBQ Restaurant · alternative | Shabu Ssam BBQ Restaurant · alternative | Shabu Ssam BBQ Restaurant · alternative | Mai Hương Restaurant - Nha Trang · alternative |
| 10 | Mai Hương Restaurant - Nha Trang · alternative | OPTIMIST Casual Cafe · alternative | Mai Hương Restaurant - Nha Trang · alternative | Shabu Ssam BBQ Restaurant · alternative |

### A3 · V5 · High

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | MaXi's | MaXi's — Chuyên pizza, có nhiều lựa chọn như Pepperoni và Quattro Formaggi; cách khoảng 1,2 km và đang mở theo lịch. | Một khách thấy pizza hơi mặn. | — | — |
| 2 | Principal | Bottega 26 | Bottega 26 — Nhà hàng Ý chuyên pizza, cách khoảng 0,6 km và đang mở theo lịch; không gian được nhận xét ấm cúng. | Có khách thấy pizza Margherita ít sốt hơn hình. | — | — |
| 3 | Principal | K.HOUSE Restaurant | K.HOUSE Restaurant — Có pizza Margherita, hải sản và bò bulgogi; cách khoảng 1,6 km và đang mở theo lịch. | Một khách phản ánh bàn bị giao sai hoặc thiếu món; có phản ánh riêng về không gian nóng. | — | — |
| 4 | Alternative | Nhà hàng Green Home | Nhà hàng Green Home — Phương án đổi vị với hải sản và món Âu; khách khen phục vụ chu đáo, cách khoảng 0,5 km và đang mở theo lịch. | — | Chưa xác nhận có pizza. | — |
| 5 | Alternative | Barrique Nha Trang | Barrique Nha Trang — Phương án ẩm thực Pháp với bò tartare và các món ốc sên được khen; cách khoảng 0,7 km và đang mở theo lịch. | — | Chưa xác nhận có pizza. | — |
| 6 | Alternative | TITO restaurant | TITO restaurant — Phương án món Âu với mì Ý và bít tết, có không khí kiểu bar; cách khoảng 0,7 km và đang mở theo lịch. | Có phản ánh riêng về bàn ghế không thoải mái và phòng nóng. | Chưa xác nhận có pizza. | — |
| 7 | Alternative | Kerala Palace Authentic Indian Restaurant | Kerala Palace Authentic Indian Restaurant — Phương án đổi sang món Ấn với cà ri và naan; cách khoảng 0,3 km và đang mở theo lịch. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa xác nhận có pizza. | — |
| 8 | Alternative | Goen Restaurant | Goen Restaurant — Phương án món Nhật–Hàn, với sashimi và suất Hamburg được khen; cách khoảng 0,6 km và đang mở theo lịch. | Hai khách nhận xét xiên nướng mặn. | Chưa xác nhận có pizza. | — |
| 9 | Alternative | Shabu Ssam BBQ Restaurant | Shabu Ssam BBQ Restaurant — Phương án thịt nướng và shabu cho hai người; khách khen thịt, hải sản và phục vụ. Quán cách khoảng 0,7 km và đang mở theo lịch. | Một khách phản ánh có tóc trong ramen; đây là báo cáo riêng lẻ. | Chưa xác nhận có pizza. | — |
| 10 | Alternative | Mai Hương Restaurant - Nha Trang | Mai Hương Restaurant - Nha Trang — Phương án hải sản với tôm và các món lẩu; cách khoảng 1,2 km và đang mở theo lịch. | Phản hồi về hải sản không đồng đều; một khách phản ánh món cừu còn sống. | Chưa xác nhận có pizza. | — |

### B3 · Compact · High

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | MaXi's | Có nhiều loại pizza trong thực đơn, điểm HOME Reviews 5,55/6 và cách khoảng 1,2 km. Không gian ấm cúng phù hợp bữa tối hai người. | Một khách nhận xét pizza hơi mặn, dù khen đế mỏng và nhiều phô mai. | — | — |
| 2 | Principal | K.HOUSE Restaurant | Thực đơn có pizza Margherita, hải sản, bò Bulgogi và pepperoni; điểm HOME Reviews 5,36/6, cách khoảng 1,6 km. | Một khách phản ánh nhiều món bị giao sai hoặc không được mang ra. | — | — |
| 3 | Principal | Bottega 26 | Chuyên pizza và món Ý, rất gần ở khoảng 0,6 km; điểm HOME Reviews 4,89/6. | Có khách nhận xét pizza nhiều dầu hoặc thiếu sốt; một khách khác phản ánh chờ món lâu. | — | — |
| 4 | Alternative | Nhà hàng Green Home | Phương án thay thế với các món Âu và hải sản, cách khoảng 0,5 km. Điểm HOME Reviews 5,56/6; khách khen phục vụ chu đáo. | — | Chưa xác minh có pizza. | — |
| 5 | Alternative | Barrique Nha Trang | Phương án thay thế cho bữa tối kiểu Pháp, có gnocchi và các món bò; cách khoảng 0,7 km, điểm HOME Reviews 5,54/6. | — | Chưa xác minh có pizza. | — |
| 6 | Alternative | TITO restaurant | Phương án thay thế với mì Ý và bít tết, cách khoảng 0,7 km; khách khen hương vị và không khí quán bar. | Có khách phản ánh sườn nguội hoặc dai; một khách cho biết mì cua mang về không có cua. | Chưa xác minh có pizza. | — |
| 7 | Alternative | Goen Restaurant | Phương án thay thế với món Nhật–Hàn và mì kiểu Âu, cách khoảng 0,6 km; không gian được khách nhận xét sạch và riêng tư. | Một số khách thấy xiên nướng mặn; một gia đình nhận xét hai phần mì Ý đều cay. | Chưa xác minh có pizza. | — |
| 8 | Alternative | Kerala Palace Authentic Indian Restaurant | Phương án thay thế bằng món Ấn, có naan, cà ri và lựa chọn chay; cách khoảng 0,3 km, điểm HOME Reviews 5,39/6. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa xác minh có pizza. | — |
| 9 | Alternative | Shabu Ssam BBQ Restaurant | Phương án thay thế với thịt và hải sản nướng, cách khoảng 0,7 km; khách khen nhân viên chu đáo và món ăn tươi ngon. | Một khách phản ánh có tóc trong mì ramen; đây là phản ánh riêng lẻ. | Chưa xác minh có pizza. | — |
| 10 | Alternative | OPTIMIST Casual Cafe | Phương án thay thế nhẹ nhàng với sandwich và các món kiểu Âu, cách khoảng 0,5 km; khách khen không gian ấm cúng. | Một khách báo có tóc trong thức ăn và mảnh nhựa trong cà phê; đây là phản ánh riêng lẻ cần lưu ý. | Chưa xác minh có pizza. | — |

### C3 · Compact · Medium

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | MaXi's | Chuyên pizza và có nhiều lựa chọn như Napoli, Pepperoni, Quattro Formaggi; cách khoảng 1,2 km. Điểm HOME Reviews tổng thể 5,55/6. | Một khách nhận xét pizza hơi mặn, dù khen đế mỏng và nhiều phô mai. | — | — |
| 2 | Principal | K.HOUSE Restaurant | Thực đơn có pizza Margherita, hải sản và Bulgogi; cách khoảng 1,6 km. Quán có không gian sát biển và được khen phục vụ chu đáo. | Có khách phản ánh món lên chậm hoặc bị sót; một ý kiến riêng thấy nhạc lớn. | — | — |
| 3 | Principal | Bottega 26 | Chuyên pizza kiểu Ý, cách khoảng 0,6 km và mở cửa theo lịch vào lúc 19:15. | Có khách chê pizza nhiều dầu hoặc Margherita ít sốt; một khách khác phản ánh chờ món lâu. | — | — |
| 4 | Alternative | Barrique Nha Trang | Phương án đổi vị sang món Âu: có gnocchi và bò tartare, trong không gian được khen ấm cúng, thuận tiện trò chuyện; cách khoảng 0,7 km. | — | Chưa có thông tin xác nhận pizza. | — |
| 5 | Alternative | TITO restaurant | Nếu muốn đổi pizza lấy mì Ý, quán có mì cua, mì hải sản và bít tết; cách khoảng 0,7 km. | Một khách mua mang về phản ánh mì cua không có cua; cũng có phản ánh chờ món và bàn ghế chưa thoải mái. | Chưa có thông tin xác nhận pizza. | — |
| 6 | Alternative | Nhà hàng Green Home | Một lựa chọn khác cho hai người thích hải sản và món Âu, chỉ cách khoảng 0,5 km; khách khen món trình bày đẹp và phục vụ chu đáo. | Một khách chê cá ngừ khô; khách khác thấy hải sản trong mì pesto chưa mọng nước. | Chưa có thông tin xác nhận pizza. | — |
| 7 | Alternative | Goen Restaurant | Đổi vị với món Nhật–Hàn như sashimi, udon và xiên nướng; cách khoảng 0,6 km. Khách khen không gian sạch và riêng tư. | Hai khách nhận xét xiên nướng mặn; một người trong số đó còn thấy thịt dai. | Chưa có thông tin xác nhận pizza. | — |
| 8 | Alternative | Kerala Palace Authentic Indian Restaurant | Phương án món Ấn gần nhất, khoảng 0,3 km, với naan, cà ri và lựa chọn chay; nhân viên được khen hỗ trợ chọn món. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa có thông tin xác nhận pizza. | — |
| 9 | Alternative | Shabu Ssam BBQ Restaurant | Nếu muốn đổi sang bữa thịt nướng và shabu, quán cách khoảng 0,7 km; khách khen thịt, hải sản và sự chu đáo của nhân viên. | Một khách phản ánh có tóc trong ramen; kết quả xử lý yêu cầu bỏ món khỏi hóa đơn không được xác nhận. | Chưa có thông tin xác nhận pizza. | — |
| 10 | Alternative | Mai Hương Restaurant - Nha Trang | Lựa chọn đổi vị sang hải sản, cách khoảng 1,2 km; tôm sú và nem chiên được khách khen. | Một khách phản ánh thịt cừu còn sống; phản hồi về hải sản cũng có ý kiến trái chiều. | Chưa có thông tin xác nhận pizza. | — |

### D3 · Compact · Low

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | MaXi's | Có nhiều lựa chọn pizza như Pepperoni, Napoli và Quattro Formaggi; cách 1,23 km, điểm HOME Reviews 5,55/6. | Một khách nhận xét pizza hơi mặn, dù khen đế mỏng và nhiều phô mai. | — | — |
| 2 | Principal | K.HOUSE Restaurant | Có pizza Margherita, hải sản và bò Bulgogi; cách 1,63 km, điểm 5,36/6. | Có khách phản ánh giao sai hoặc thiếu món; một phản ánh khác nhắc đến nhạc lớn. | — | — |
| 3 | Principal | Bottega 26 | Chuyên pizza và món Ý, gần nhất trong nhóm chính ở 0,57 km; điểm 4,89/6. | Có phản hồi pizza nhiều dầu hoặc thiếu sốt; một khách phản ánh chờ món lâu. | — | — |
| 4 | Alternative | Nhà hàng Green Home | Lựa chọn thay đổi với hải sản, bít tết và món Âu; cách 0,50 km, điểm 5,56/6. | — | — | — |
| 5 | Alternative | Barrique Nha Trang | Đổi sang bữa tối kiểu Pháp với gnocchi, bò và phô mai; cách 0,66 km, điểm 5,54/6. | — | — | — |
| 6 | Alternative | TITO restaurant | Thay pizza bằng mì Ý hải sản hoặc bít tết trong không khí quán bar; cách 0,68 km, điểm 5,30/6. | Có phản ánh về bàn ghế bất tiện và chờ món; một khách cho biết mì cua mang về không có cua. | — | — |
| 7 | Alternative | Goen Restaurant | Đổi vị với món Nhật–Hàn như sashimi và xiên nướng; cách 0,59 km, điểm 5,45/6. | Hai khách nhận xét xiên nướng mặn; một người còn thấy dai. | — | — |
| 8 | Alternative | Kerala Palace Authentic Indian Restaurant | Bữa Ấn với cà ri, naan và nhiều món chay là một lựa chọn khác; cách 0,32 km, điểm 5,39/6. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | — | — |
| 9 | Alternative | Mai Hương Restaurant - Nha Trang | Đổi sang hải sản, với tôm và các món ốc trong thực đơn; cách 1,23 km, điểm 5,28/6. | Một khách phản ánh phần thịt cừu còn sống; có ý kiến không hài lòng về hải sản. | — | — |
| 10 | Alternative | Shabu Ssam BBQ Restaurant | Một bữa thịt và hải sản kiểu shabu, BBQ để đổi vị; cách 0,72 km, điểm 5,36/6. | Một khách phản ánh có tóc trong ramen; kết quả xử lý khiếu nại không rõ. | — | — |

## Fichiers

Le [JSON détaillé](campagne-terra.json) contient les 12 résultats, les candidats, les mesures et les empreintes de contrôle. Les identifiants sont propres à chaque scénario. Le texte du modèle est reproduit après filtrage des données sensibles.

Les 18 tests techniques locaux ont réussi. La campagne a utilisé une route temporaire protégée dans la fonction de test. Les contrôles de fermeture figurent dans le JSON.
