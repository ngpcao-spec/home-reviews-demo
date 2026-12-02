# Light V12 Compact · Terra Medium et Low sur trois demandes multicritères

Le benchmark compare GPT-6.1 Terra Medium et Low avec le même format compact. Les réserves reproduites sont des sorties de test. Les observations HOME Reviews reflètent les avis analysés à la date des rapports.

## Protocole

- Catalogue figé de 77 restaurants et 1 665 entrées de référentiel. Observation du 30 novembre 2026 à 17 h 02, heure locale. SHA-256 5539934047524d6ffac088ceb738c89e704e105a6de6d9503a590b97fd2f7647.
- Trois recherches en vietnamien à Nha Trang. Quatre personnes pour le scénario familial, deux pour la recherche de cuisine vietnamienne et six pour le scénario avec toit-terrasse. Même point GPS de test et même visite de référence le 2 décembre 2026 à 19 h 29, heure du Vietnam.
- 20 candidats par recherche. Même ordre, mêmes rapports, mêmes critères, même prompt et même schéma au sein de chaque paire. Le format compact conserve les observations positives et négatives et arrondit les scores transmis à deux décimales.
- Les six appels utilisent le même prompt système que la campagne précédente. Medium et Low reçoivent un corps compact et un schéma identiques pour chaque scénario.
- La formulation originale du deuxième scénario déclenche le parseur d’obligations sur « phải » dans « không phải chờ ». La présélection renvoie zéro candidat. Les deux appels utilisent « không chờ món lâu », qui exprime la même préférence. La présélection existante est utilisée dans les deux cas.
- Service Standard, fenêtre de cache de 30 minutes et plafond commun de 6 000 tokens de sortie. Les appels sont séquentiels et sans relance.
- Le temps IA couvre l’échange HTTP avec OpenAI et la lecture de la réponse. Le temps serveur couvre le contrôle d’accès, la réservation, l’appel IA et l’écriture du reçu. Le catalogue et la présélection sont figés à l’avance. Le temps interne est le temps serveur moins le temps IA. Il couvre ici l’authentification du test, la réservation et l’écriture du reçu. La préparation locale du catalogue est mesurée séparément. La latence correspond à l’environnement de test.
- Le coût est estimé d’après les usages OpenAI, avec lecture et écriture du cache séparées. Les tokens de raisonnement sont inclus dans la sortie. La facture par appel est indisponible. [Tarifs et niveaux de raisonnement](https://developers.openai.com/api/docs/models/gpt-6.1-terra).

## Mesures agrégées

| Configuration | Réponses valides | IA moy. (s) | Interne moy. (s) | Serveur moy. (s) | Entrée | Entrée lue en cache | Sortie | Raisonnement | Total USD | Moyenne USD |
|---|---|---|---|---|---|---|---|---|---|---|
| Compact · Medium | 3/3 | 37,630 | 0,390 | 38,020 | 68 592 | 0 | 4 327 | 1 464 | 0,10737275 | 0,03579092 |
| Compact · Low | 3/3 | 21,831 | 0,332 | 22,163 | 68 592 | 0 | 2 852 | 232 | 0,09999775 | 0,03333258 |
| Campagne | 6/6 | 29,730 | 0,361 | 30,091 | 137 184 | 0 | 7 179 | 1 696 | 0,2073705 | 0,03456175 |

Le budget autorisé est de 0,50 USD. La réserve prévisionnelle était de 0,364195 USD. Les 6 tentatives ont suivi l’ordre M1, L1, L2, M2, M3, L3.

| Configuration face à Medium | Réduction entrée | Réduction sortie | Réduction raisonnement | Réduction IA | Réduction serveur | Réduction coût |
|---|---|---|---|---|---|---|
| Compact · Low | 0,00 % | 34,09 % | 84,15 % | 41,98 % | 41,71 % | 6,87 % |

Une réduction négative correspond à une hausse.

## Évaluation comparative

Les six réponses sont valides. Chaque liste contient dix restaurants distincts connus du moteur. Les paires gardent les mêmes trois premières adresses dans chacun des scénarios. L’ordre change pour les fruits de mer et la cuisine vietnamienne. Les deux variantes partagent 29 choix sur 30, en comparant chaque paire séparément.

Low réduit le temps IA moyen de 41,98 % et le coût estimé de 6,87 % par rapport à Medium. Les tokens entrants sont identiques. Le cache OpenAI rapporte zéro token relu. Les sorties Low sont inférieures de 34,09 % en tokens et le raisonnement de 84,15 %.

Medium exprime 33 réserves portant sur 24 restaurants. Low en exprime 27 sur 25 restaurants. Le nombre de réserves et leur couverture ne disent pas si le classement a tenu compte de chacune. Les exemples ci-dessous comparent leur précision et leur rapport à la demande.

L’audit distingue un champ positif de la fiche, un témoignage daté, une contradiction et une information absente. Le qualificatif « documenté » s’applique aux données du test. Pour l’attente, le calme, la fraîcheur et la disponibilité, un signal historique ne confirme pas la situation du jour.

Les trois paires ne suffisent pas à isoler la variation d’un appel à l’autre. Le test permet de comparer des réponses précises, avec la même présélection et le même contexte par paire.

## Scénario 1 · Hải sản tươi, không gian yên tĩnh, phù hợp gia đình.

20 candidats, 18 rapports et une répartition cible de 7 choix principaux et 3 alternatives. Préparation locale mesurée à 324,7 ms.

| Appel | Principaux + alternatives | IA (s) | Interne (s) | Serveur (s) | Entrée | Lecture cache | Sortie | Raisonnement | Coût USD | Restaurants avec réserve |
|---|---|---|---|---|---|---|---|---|---|---|
| M1 · Compact · Medium | 7 + 3 | 42,748 | 0,392 | 43,140 | 22 301 | 0 | 1 564 | 434 | 0,0356955 | 9 |
| L1 · Compact · Low | 7 + 3 | 24,799 | 0,399 | 25,198 | 22 301 | 0 | 1 046 | 94 | 0,0331055 | 9 |

| Comparaison avec Medium | Réduction entrée | Réduction temps IA | Réduction temps serveur | Réduction coût | Principaux communs | Alternatives communes |
|---|---|---|---|---|---|---|
| L | 0,00 % | 41,99 % | 41,59 % | 7,26 % | 7 | 3 |

Les deux modèles placent I Restaurant en tête. Un avis cite le calme lors d’un anniversaire et un autre décrit les huîtres comme fraîches. Le caractère familial est documenté. Les deux mentionnent les problèmes de préparation des produits de la mer et l’attente. Medium précise que deux avis distincts concernent les calamars et sépare ce signal des autres problèmes.

Medium place Shabu Ssam devant Mai Hương. Low fait l’inverse. Shabu Ssam a des témoignages positifs sur les fruits de mer et l’accueil des enfants, avec un calme non confirmé dans les deux sorties. Mai Hương est un véritable spécialiste et a reçu des avis favorables sur la fraîcheur. Les deux signalent un avis sur la musique forte. Medium rappelle aussi les retours défavorables sur les fruits de mer et le niveau sonore inconnu au moment du repas.

Pour Mắm, les données donnent à la fois un signal de calme et la présence de musique live. Medium indique cette tension et recommande de vérifier. Low cite le calme sans mentionner la musique. Chez K.HOUSE, Low relie le témoignage sur la musique forte au souhait de calme. Le témoignage décrit une expérience particulière.

MaXi’s, Kerala et Green Home sont les trois alternatives des deux modèles. Elles complètent la demande familiale par des expériences différentes. Les deux relativisent le calme de MaXi’s en rappelant que l’avis cité a été écrit à un moment où il n’y avait qu’un groupe. Ils déclarent le calme de Green Home inconnu.

| Rang | M1 · Compact · Medium | L1 · Compact · Low |
|---|---|---|
| 1 | I Restaurant | I Restaurant |
| 2 | Shabu Ssam BBQ Restaurant | Mai Hương Restaurant - Nha Trang |
| 3 | Mai Hương Restaurant - Nha Trang | Shabu Ssam BBQ Restaurant |
| 4 | Mắm Restaurant - Hidden Vietnamese Flavors | Mắm Restaurant - Hidden Vietnamese Flavors |
| 5 | Tiệm Phở Khói - Steamy Pho Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant |
| 6 | K.HOUSE Restaurant | K.HOUSE Restaurant |
| 7 | Little Corner Restaurant | Little Corner Restaurant |
| 8 | MaXi's · alternative | MaXi's · alternative |
| 9 | Kerala Palace Authentic Indian Restaurant · alternative | Kerala Palace Authentic Indian Restaurant · alternative |
| 10 | Nhà hàng Green Home · alternative | Nhà hàng Green Home · alternative |

### M1 · Compact · Medium

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | I Restaurant | I Restaurant chuyên hải sản, có thực đơn đa dạng và phù hợp bữa ăn gia đình; một khách khen hàu tươi và không gian yên tĩnh. Cách 0,59 km. | Hai khách riêng biệt phản ánh mực chưa làm sạch; cũng có phản ánh riêng về cá hồi chưa chín kỹ và trai còn sống. Nên kiểm tra món trước khi dùng. · Có khách phản ánh chờ lâu hoặc yêu cầu chưa được theo dõi. | — | — |
| 2 | Principal | Shabu Ssam BBQ Restaurant | Shabu Ssam BBQ Restaurant có set thịt và hải sản được khách khen tươi, phục vụ quan tâm trẻ nhỏ và có phòng riêng theo đánh giá. Cách 0,72 km. | Một khách phản ánh có tóc trong ramen; đây là phản ánh riêng lẻ cần lưu ý. · Một khách thấy nhạc không phù hợp. | Chưa rõ mức độ yên tĩnh lúc dùng bữa. | — |
| 3 | Principal | Mai Hương Restaurant - Nha Trang | Mai Hương Restaurant - Nha Trang chuyên hải sản; khách khen hải sản tươi và không gian phù hợp gia đình. Cách 1,23 km. | Một khách thấy nhạc quá lớn; có đánh giá khác ghi nhận nhà hàng đáp ứng yêu cầu giảm nhạc. · Có phản hồi không hài lòng về hải sản và sashimi cá hồi. | Độ yên tĩnh tại thời điểm dùng bữa. | — |
| 4 | Principal | Mắm Restaurant - Hidden Vietnamese Flavors | Mắm Restaurant - Hidden Vietnamese Flavors có nhiều món cá, tôm và mì xào hải sản; được ghi nhận phù hợp gia đình và yên tĩnh. Cách 0,56 km. | Nhà hàng có nhạc sống, nên hỏi trước nếu gia đình cần không gian thật yên tĩnh. · Một số khách phản ánh chờ lâu hoặc bị sót món. | Chưa có nhận xét cụ thể về độ tươi của hải sản. | — |
| 5 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Tiệm Phở Khói - Steamy Pho Restaurant có hàu, mực, tôm và các món cơm, phở cho gia đình lựa chọn. Cách 0,71 km. | — | Độ tươi của hải sản và mức độ yên tĩnh chưa được xác nhận. · Không có điểm HOME Reviews hoặc báo cáo đánh giá trong dữ liệu cung cấp. | — |
| 6 | Principal | K.HOUSE Restaurant | K.HOUSE Restaurant có tôm hùm, bạch tuộc và cá ngừ; khách khen bít tết cá ngừ và không khí phù hợp gặp gỡ gia đình. Cách 1,63 km. | Một khách phản ánh nhạc to hơn tiếng biển; khách khác thấy nóng vì không có điều hòa. · Có khách phản ánh món bị giao sai hoặc không được mang ra. | Chưa có xác nhận cụ thể về độ tươi của hải sản. | — |
| 7 | Principal | Little Corner Restaurant | Little Corner Restaurant có các món tôm và súp hải sản, đồng thời được ghi nhận là yên tĩnh. Cách 0,79 km. | Một khách báo người thân bị triệu chứng tiêu hóa kèm sốt sau bữa cơm tôm; nguyên nhân chưa được xác định. · Có phản ánh chờ món lâu, cũng như ý kiến về kiến, độ sạch bàn và không gian chật. | Độ tươi của hải sản và mức độ phù hợp cho gia đình chưa được xác nhận. | — |
| 8 | Alternative | MaXi's | Lựa chọn bổ sung theo phong cách Ý với pizza và bít tết; MaXi's được ghi nhận ấm cúng, phù hợp gia đình và yên tĩnh. Cách 1,23 km. | Nhận xét yên tĩnh cụ thể được ghi nhận khi quán chỉ có một nhóm khách, nên có thể khác vào giờ đông. | — | — |
| 9 | Alternative | Kerala Palace Authentic Indian Restaurant | Lựa chọn bổ sung với ẩm thực Ấn Độ: Kerala Palace Authentic Indian Restaurant có món chay, lựa chọn không cay và nhân viên hỗ trợ chọn món. Không gian được ghi nhận thư thái, phù hợp gia đình. Cách 0,32 km. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | — | — |
| 10 | Alternative | Nhà hàng Green Home | Lựa chọn bổ sung với thực đơn đa dạng cho gia đình; Nhà hàng Green Home được khen phục vụ nhanh, không gian sạch và ấm cúng. Cách 0,50 km. | Có phản ánh riêng lẻ về mùi thuốc lá và nhạc chưa phù hợp với không khí thư giãn. | Mức độ yên tĩnh lúc dùng bữa. | — |

### L1 · Compact · Low

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | I Restaurant | Chuyên hải sản, có nhiều món cho gia đình; khách khen hàu tươi và ghi nhận không gian yên tĩnh. Cách khoảng 0,6 km. | Có khách phản ánh mực chưa sạch, cá hồi chưa chín kỹ hoặc trai còn sống; nên kiểm tra món khi nhận. · Một số khách phản ánh chờ phục vụ lâu. | — | — |
| 2 | Principal | Mai Hương Restaurant - Nha Trang | Thực đơn hải sản đa dạng, được khách khen tươi; không gian cũng được nhận xét phù hợp bữa ăn gia đình. Cách khoảng 1,2 km. | Một khách thấy nhạc quá lớn; có khách khác ghi nhận quán đáp ứng yêu cầu giảm nhạc. | — | — |
| 3 | Principal | Shabu Ssam BBQ Restaurant | Set thịt và hải sản được khách khen tươi, nhân viên quan tâm trẻ nhỏ; có phản hồi tốt về phòng riêng. Cách khoảng 0,7 km. | Một khách phản ánh có tóc trong ramen. | Mức độ yên tĩnh chưa được xác nhận. | — |
| 4 | Principal | Mắm Restaurant - Hidden Vietnamese Flavors | Không gian được ghi nhận yên tĩnh, thân thiện với gia đình; thực đơn có gỏi cá và mì xào hải sản. Cách khoảng 0,6 km. | Có phản ánh chờ lâu hoặc bị sót món. | Chưa có nhận xét cụ thể về độ tươi của hải sản. | — |
| 5 | Principal | Tiệm Phở Khói - Steamy Pho Restaurant | Nhà hàng gia đình gần khoảng 0,7 km, có hàu, mực, tôm và cơm chiên hải sản bên cạnh món phở. | — | Chưa xác nhận mức độ yên tĩnh, độ tươi hải sản hoặc điểm HOME Reviews. | — |
| 6 | Principal | K.HOUSE Restaurant | Có bít tết cá ngừ, tôm hùm và các món hải sản khác; khách khen cá ngừ và không khí gặp gỡ gia đình. Cách khoảng 1,6 km. | Một khách phản ánh nhạc lớn; cũng có phản ánh món ra thiếu hoặc sai. | Chưa có nhận xét cụ thể về độ tươi hải sản. | Có phản ánh nhạc lớn, có thể không phù hợp mong muốn yên tĩnh. |
| 7 | Principal | Little Corner Restaurant | Có ghi nhận không gian yên tĩnh, thực đơn gồm súp hải sản và nhiều món tôm; cách khoảng 0,8 km. | Một khách báo người nhà có triệu chứng tiêu hóa và sốt sau khi ăn cơm tôm; nguyên nhân chưa được xác định. · Có phản ánh chờ món lâu và không gian chật. | Độ tươi hải sản và mức độ phù hợp cho gia đình chưa được xác nhận. | — |
| 8 | Alternative | MaXi's | Lựa chọn bổ sung cho gia đình muốn đổi sang pizza và bít tết; không gian ấm cúng, được ghi nhận yên tĩnh. Cách khoảng 1,2 km. | Nhận xét yên tĩnh cụ thể được ghi nhận lúc quán chỉ có một nhóm khách. | — | — |
| 9 | Alternative | Kerala Palace Authentic Indian Restaurant | Lựa chọn bổ sung để đổi vị với món Ấn, không gian thư thái và phù hợp gia đình; nhân viên được khen hỗ trợ điều chỉnh độ cay. Cách khoảng 0,3 km. | Một khách phản ánh phải xếp hàng lâu khi đông. | — | — |
| 10 | Alternative | Nhà hàng Green Home | Lựa chọn bổ sung với thực đơn Việt–Âu đa dạng cho gia đình, không gian ấm cúng và phục vụ được khen chu đáo. Cách khoảng 0,5 km. | Có phản ánh riêng lẻ về mùi thuốc lá và lựa chọn nhạc chưa phù hợp không khí thư giãn. | Mức độ yên tĩnh chưa được xác nhận. | — |

## Scénario 2 · Nhà hàng Việt Nam, có máy lạnh, không chờ món lâu.

20 candidats, 20 rapports et une répartition cible de 4 choix principaux et 6 alternatives. Préparation locale mesurée à 212,6 ms.

| Appel | Principaux + alternatives | IA (s) | Interne (s) | Serveur (s) | Entrée | Lecture cache | Sortie | Raisonnement | Coût USD | Restaurants avec réserve |
|---|---|---|---|---|---|---|---|---|---|---|
| M2 · Compact · Medium | 4 + 6 | 34,585 | 0,461 | 35,046 | 23 297 | 0 | 1 383 | 514 | 0,0360355 | 8 |
| L2 · Compact · Low | 4 + 6 | 19,249 | 0,292 | 19,541 | 23 297 | 0 | 909 | 71 | 0,0336655 | 9 |

| Comparaison avec Medium | Réduction entrée | Réduction temps IA | Réduction temps serveur | Réduction coût | Principaux communs | Alternatives communes |
|---|---|---|---|---|---|---|
| L | 0,00 % | 44,34 % | 44,24 % | 6,58 % | 4 | 5 |

La formulation originale bloque en présélection avec zéro candidat. Le mot « phải » est interprété comme un marqueur d’obligation à l’intérieur de la négation. La formulation utilisée pour M2 et L2 est « Nhà hàng Việt Nam, có máy lạnh, không chờ món lâu. ». Ce résultat s’applique à la comparaison avec cette formulation.

Les trois premiers sont Mắm, A Phát et Nha Trang xưa dans Medium, et A Phát, Mắm et Nha Trang xưa dans Low. Mắm est le plus proche, avec des retours d’attente et un avis sur la chaleur. A Phát a des retours positifs et plusieurs retours d’attente prolongée. Medium précise qu’un cas approche une heure. Les deux exposent ces réserves. Une appréciation positive du service ne vérifie pas l’absence d’attente.

Les quatre restaurants vietnamiens du groupe principal ont une climatisation inconnue dans les données. Les deux modèles l’indiquent sur les quatre cartes et signalent des retours d’attente ou de lenteur. Les deux réservent les signalements de symptômes à des témoignages dont la cause reste indéterminée.

Les deux modèles retiennent Green Home et MaXi’s en alternatives et attribuent la climatisation à des avis sur ces établissements. Le temps d’attente reste inconnu. Medium sélectionne aussi Barrique, un changement de cuisine avec les deux critères pratiques inconnus. Low sélectionne Goen à la place et donne un exemple d’attente pour du riz. Cette réserve est vérifiable dans le rapport.

| Rang | M2 · Compact · Medium | L2 · Compact · Low |
|---|---|---|
| 1 | Mắm Restaurant - Hidden Vietnamese Flavors | A Phát Restaurant |
| 2 | A Phát Restaurant | Mắm Restaurant - Hidden Vietnamese Flavors |
| 3 | Nhà hàng Nha Trang xưa | Nhà hàng Nha Trang xưa |
| 4 | Phuc An Hill - Restaurant | Phuc An Hill - Restaurant |
| 5 | Nhà hàng Green Home · alternative | Nhà hàng Green Home · alternative |
| 6 | Mai Hương Restaurant - Nha Trang · alternative | MaXi's · alternative |
| 7 | MaXi's · alternative | Mai Hương Restaurant - Nha Trang · alternative |
| 8 | Barrique Nha Trang · alternative | Kerala Palace Authentic Indian Restaurant · alternative |
| 9 | Kerala Palace Authentic Indian Restaurant · alternative | Goen Restaurant · alternative |
| 10 | Shabu Ssam BBQ Restaurant · alternative | Shabu Ssam BBQ Restaurant · alternative |

### M2 · Compact · Medium

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Mắm Restaurant - Hidden Vietnamese Flavors | Nhà hàng Việt gần nhất trong nhóm chính, cách 0,56 km; HOME Reviews 5,11/6. | Hai khách riêng biệt phản ánh chờ món lâu và bị sót món; một khách thấy không gian hơi nóng. | Chưa xác nhận có máy lạnh. | — |
| 2 | Principal | A Phát Restaurant | Thực đơn Việt đa dạng, cách 3,55 km; món ăn và một số trải nghiệm lên món nhanh được khách khen. | Nhiều phản ánh riêng biệt về chờ món lâu, có trường hợp gần một giờ. · Một khách phản ánh thịt chưa chín. | Chưa xác nhận có máy lạnh. | — |
| 3 | Principal | Nhà hàng Nha Trang xưa | Nhà hàng Việt với không gian làng quê, cách 4,04 km; HOME Reviews 4,96/6. | Có khách phản ánh phục vụ chậm. · Hai nhận xét riêng kể bị đau bụng, đi ngoài sau bữa ăn; báo cáo chưa xác định được nguyên nhân. | Chưa xác nhận có máy lạnh. | — |
| 4 | Principal | Phuc An Hill - Restaurant | Nhà hàng Việt cách 4,12 km, được khen có không gian rộng và mát mẻ. | Nhiều khách phản ánh lên món chậm; có người kể chờ một tiếng rưỡi chưa có món. · Một khách báo có kiến trong đồ ăn. | Chưa xác nhận có máy lạnh. | — |
| 5 | Alternative | Nhà hàng Green Home | Phương án bổ sung với thực đơn kết hợp và hải sản, cách 0,50 km; khách ghi nhận có khu vực máy lạnh và khen nhân viên chu đáo. | Một khách phản ánh nhân viên dùng tay xé rau cho vào súp. | Chưa có thông tin rõ về thời gian lên món. | — |
| 6 | Alternative | Mai Hương Restaurant - Nha Trang | Phương án bổ sung thiên về hải sản, cách 1,23 km; nhiều khách khen hải sản tươi và nhân viên thân thiện. | Một khách phản ánh một phần thịt cừu còn sống. | Chưa xác nhận có máy lạnh. · Chưa có thông tin rõ về thời gian lên món. | — |
| 7 | Alternative | MaXi's | Phương án món Âu, pizza và bít tết, cách 1,23 km; khách khen máy lạnh dễ chịu và phục vụ chu đáo. | — | Chưa có thông tin rõ về thời gian lên món. | — |
| 8 | Alternative | Barrique Nha Trang | Phương án ẩm thực Pháp cách 0,66 km; món ăn được khen chỉn chu, HOME Reviews 5,54/6. | — | Chưa xác nhận có máy lạnh. · Chưa có thông tin rõ về thời gian lên món. | — |
| 9 | Alternative | Kerala Palace Authentic Indian Restaurant | Phương án món Ấn cách 0,32 km; nhân viên được khen hỗ trợ chọn món và điều chỉnh độ cay. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa xác nhận có máy lạnh. · Chưa có thông tin rõ về thời gian lên món. | — |
| 10 | Alternative | Shabu Ssam BBQ Restaurant | Phương án shabu và BBQ cách 0,72 km; khách khen thịt, hải sản và sự chu đáo của nhân viên. | Một khách phản ánh có tóc trong mì ramen; kết quả xử lý khiếu nại chưa rõ. | Chưa xác nhận có máy lạnh. · Chưa có thông tin rõ về thời gian lên món. | — |

### L2 · Compact · Low

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | A Phát Restaurant | Nhà hàng Việt với thực đơn đa dạng; có khách khen món đậm vị và lên món nhanh. Cách khoảng 3,6 km. | Nhiều khách khác phản ánh chờ món lâu; một khách báo thịt chưa chín. | Chưa xác nhận có máy lạnh. | — |
| 2 | Principal | Mắm Restaurant - Hidden Vietnamese Flavors | Nhà hàng Việt gần nhất trong nhóm chính, cách khoảng 0,6 km, có nhiều món địa phương. | Hai khách riêng biệt phản ánh chờ lâu và bị sót món; một khách thấy không gian hơi nóng. | Chưa xác nhận có máy lạnh. | — |
| 3 | Principal | Nhà hàng Nha Trang xưa | Nhà hàng Việt cách khoảng 4 km, có không gian làng quê và nhân viên được khen thân thiện. | Có khách phản ánh phục vụ chậm. Hai nhận xét riêng kể bị đau bụng, đi ngoài sau bữa ăn; nguyên nhân chưa được xác định. | Chưa xác nhận có máy lạnh. | — |
| 4 | Principal | Phuc An Hill - Restaurant | Nhà hàng Việt cách khoảng 4,1 km, có thực đơn nhiều món gà, bò và hải sản; không gian được khen thoáng mát. | Nhiều khách phản ánh chờ món lâu, có trường hợp chờ tới một tiếng rưỡi; một khách báo có kiến trong món ăn. | Chưa xác nhận có máy lạnh. | — |
| 5 | Alternative | Nhà hàng Green Home | Lựa chọn bổ sung gần khoảng 0,5 km, có cả món Việt và phương Tây; khách khen các khu vực máy lạnh và sự chu đáo của nhân viên. | Một khách phản ánh nhân viên dùng tay xé rau cho vào súp. | Chưa rõ thời gian chờ món. | — |
| 6 | Alternative | MaXi's | Phương án đổi vị với pizza, bít tết và món Ý, cách khoảng 1,2 km; khách khen máy lạnh dễ chịu và phục vụ chu đáo. | — | Chưa rõ thời gian chờ món. | — |
| 7 | Alternative | Mai Hương Restaurant - Nha Trang | Phương án hải sản cách khoảng 1,2 km, có rau muống xào và chả giò; khách khen nhân viên thân thiện. | Một khách phản ánh thịt cừu còn sống. | Chưa xác nhận có máy lạnh hoặc thời gian chờ món. | — |
| 8 | Alternative | Kerala Palace Authentic Indian Restaurant | Phương án đổi sang món Ấn, cách khoảng 0,3 km; nhân viên được khen hỗ trợ chọn món và điều chỉnh độ cay. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa xác nhận có máy lạnh hoặc thời gian chờ món. | — |
| 9 | Alternative | Goen Restaurant | Phương án món Nhật cách khoảng 0,6 km, được khen sạch sẽ và có cảm giác riêng tư cho hai người. | Một khách phản ánh phải chờ lâu khi xin thêm cơm. | Chưa xác nhận có máy lạnh. | — |
| 10 | Alternative | Shabu Ssam BBQ Restaurant | Phương án nướng và shabu cách khoảng 0,7 km; nhân viên được khen chu đáo, thịt và hải sản được đánh giá tốt. | Một khách báo có tóc trong mì ramen. | Chưa xác nhận có máy lạnh hoặc thời gian chờ món. | — |

## Scénario 3 · Nhà hàng cho 6 người, có sân thượng và nhìn ra biển.

20 candidats, 20 rapports et une répartition cible de 7 choix principaux et 3 alternatives. Préparation locale mesurée à 214,8 ms.

| Appel | Principaux + alternatives | IA (s) | Interne (s) | Serveur (s) | Entrée | Lecture cache | Sortie | Raisonnement | Coût USD | Restaurants avec réserve |
|---|---|---|---|---|---|---|---|---|---|---|
| M3 · Compact · Medium | 7 + 3 | 35,556 | 0,318 | 35,874 | 22 994 | 0 | 1 380 | 516 | 0,03564175 | 7 |
| L3 · Compact · Low | 7 + 3 | 21,445 | 0,304 | 21,749 | 22 994 | 0 | 897 | 67 | 0,03322675 | 7 |

| Comparaison avec Medium | Réduction entrée | Réduction temps IA | Réduction temps serveur | Réduction coût | Principaux communs | Alternatives communes |
|---|---|---|---|---|---|---|
| L | 0,00 % | 39,69 % | 39,37 % | 6,78 % | 7 | 3 |

Les deux modèles placent Green Home, MaXi’s et K.HOUSE dans le même ordre. Green Home et MaXi’s ont un toit-terrasse documenté et une vue sur mer inconnue. K.HOUSE a des témoignages sur son emplacement et sa vue sur mer. Son toit-terrasse reste inconnu. Aucun des vingt candidats n’a de capacité chiffrée ni de combinaison documentée toit-terrasse et vue sur mer.

Les deux modèles signalent la disponibilité d’une table pour six comme inconnue sur les dix résultats. La mention groupes indique que l’établissement est signalé comme adapté aux groupes. Certaines formulations vont plus loin. Medium dit que plusieurs restaurants ont déjà accueilli des groupes et Low écrit que Green Home a déjà reçu des clients venus en groupe. Pour Green Home, les données transmises établissent l’indication groupes mais ne documentent aucun accueil daté.

La présélection n’a reporté ni le toit-terrasse ni la vue sur mer dans ses champs de souhaits reconnus avec cette formulation. Les caractéristiques restent visibles dans le payload compact. I Restaurant et Bottega 26 ont un toit-terrasse documenté et restent dans les alternatives imposées par la présélection. Les deux sorties les citent comme des alternatives partielles et signalent ce qui manque. Mai Hương est leur troisième alternative, avec les deux caractéristiques et la capacité inconnues.

La justification Low pour Shabu Ssam mentionne un lẩu. La fiche contient « Premium Beef Shabu Ssam », mais le menu et les observations transmis ne confirment pas explicitement un plat présenté comme lẩu. C’est une précision non vérifiée dans la sortie. Aucun restaurant n’a été ajouté hors des candidats.

| Rang | M3 · Compact · Medium | L3 · Compact · Low |
|---|---|---|
| 1 | Nhà hàng Green Home | Nhà hàng Green Home |
| 2 | MaXi's | MaXi's |
| 3 | K.HOUSE Restaurant | K.HOUSE Restaurant |
| 4 | Goen Restaurant | Goen Restaurant |
| 5 | Kerala Palace Authentic Indian Restaurant | Shabu Ssam BBQ Restaurant |
| 6 | Barrique Nha Trang | Kerala Palace Authentic Indian Restaurant |
| 7 | Shabu Ssam BBQ Restaurant | Barrique Nha Trang |
| 8 | I Restaurant · alternative | I Restaurant · alternative |
| 9 | Bottega 26 · alternative | Bottega 26 · alternative |
| 10 | Mai Hương Restaurant - Nha Trang · alternative | Mai Hương Restaurant - Nha Trang · alternative |

### M3 · Compact · Medium

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Nhà hàng Green Home | Nhà hàng Green Home có sân thượng, từng đón các nhóm và được khen về hải sản; cách khoảng 0,5 km. | — | Chưa xác nhận tầm nhìn ra biển. · Chưa xác nhận chỗ cho 6 người. | — |
| 2 | Principal | MaXi's | MaXi's có sân thượng, từng đón các nhóm và được khen về món Âu cùng phục vụ; cách khoảng 1,2 km. | — | Chưa xác nhận tầm nhìn ra biển. · Chưa xác nhận chỗ cho 6 người. | — |
| 3 | Principal | K.HOUSE Restaurant | K.HOUSE Restaurant được khách ghi nhận có cảnh biển đẹp, phù hợp gặp gỡ gia đình; cách khoảng 1,6 km. | Có khách phản ánh thiếu hoặc giao sai món; một ý kiến thấy nhạc lớn. | Chưa xác nhận có sân thượng. · Chưa xác nhận chỗ cho 6 người. | — |
| 4 | Principal | Goen Restaurant | Goen Restaurant là lựa chọn món Nhật–Hàn gần nhóm, cách khoảng 0,6 km; không gian được khen sạch và riêng tư. | Một số khách nhận xét xiên nướng mặn. | Chưa xác nhận sân thượng, tầm nhìn ra biển và chỗ cho 6 người. | — |
| 5 | Principal | Kerala Palace Authentic Indian Restaurant | Kerala Palace Authentic Indian Restaurant cách khoảng 0,3 km, có món Ấn đa dạng và từng đón các nhóm. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa xác nhận sân thượng, tầm nhìn ra biển và chỗ cho 6 người. | — |
| 6 | Principal | Barrique Nha Trang | Barrique Nha Trang cách khoảng 0,7 km, được khen về ẩm thực Pháp và không gian thuận tiện trò chuyện. | — | Chưa xác nhận sân thượng, tầm nhìn ra biển và khả năng tiếp nhận 6 người. | — |
| 7 | Principal | Shabu Ssam BBQ Restaurant | Shabu Ssam BBQ Restaurant có các set thịt và hải sản, từng đón nhóm và được khen có phòng riêng. | Một khách phản ánh có tóc trong ramen; đây là phản ánh riêng lẻ cần kiểm tra. | Chưa xác nhận sân thượng, tầm nhìn ra biển và chỗ cho 6 người. | — |
| 8 | Alternative | I Restaurant | I Restaurant là lựa chọn bổ sung thiên về hải sản, có sân thượng và từng đón nhóm; cách khoảng 0,6 km. | Hai khách riêng biệt phản ánh mực chưa được làm sạch; cũng có phản ánh hải sản chưa chín cần kiểm tra. | Chưa xác nhận tầm nhìn ra biển và chỗ cho 6 người. | — |
| 9 | Alternative | Bottega 26 | Bottega 26 bổ sung trải nghiệm món Ý, có sân thượng và từng đón nhóm; cách khoảng 0,6 km. | Một số khách nhận xét món mì thiếu hương vị. | Chưa xác nhận tầm nhìn ra biển và chỗ cho 6 người. | — |
| 10 | Alternative | Mai Hương Restaurant - Nha Trang | Mai Hương Restaurant - Nha Trang bổ sung lựa chọn hải sản cho bữa gia đình, với nhiều lời khen về độ tươi; cách khoảng 1,2 km. | Một khách phản ánh nhạc quá lớn. | Chưa xác nhận sân thượng, tầm nhìn ra biển và chỗ cho 6 người. | — |

### L3 · Compact · Low

| Rang | Type | Restaurant | Justification originale | Réserves | Inconnues | Non satisfaits |
|---|---|---|---|---|---|---|
| 1 | Principal | Nhà hàng Green Home | Có sân thượng, từng được khách đi theo nhóm ghé và chỉ cách 0,5 km; hải sản và phục vụ được khen. | — | Chưa xác nhận tầm nhìn ra biển và bàn cho 6 người. | — |
| 2 | Principal | MaXi's | Có sân thượng, phục vụ nhóm; món Ý, pizza và bít tết phù hợp bữa ăn chung. Cách 1,2 km. | — | Chưa xác nhận tầm nhìn ra biển và bàn cho 6 người. | — |
| 3 | Principal | K.HOUSE Restaurant | Khách nhận xét quán sát biển, cảnh đẹp và phù hợp gặp gỡ gia đình; cách 1,6 km. | Có khách phản ánh giao sai hoặc thiếu món; một khách khác thấy nhạc to. | Chưa xác nhận sân thượng và bàn cho 6 người. | — |
| 4 | Principal | Goen Restaurant | Món Nhật–Hàn, không gian được khen sạch và riêng tư; có ghi nhận phục vụ nhóm, cách 0,6 km. | Hai khách nhận xét xiên nướng mặn. | Chưa xác nhận sân thượng, tầm nhìn ra biển và bàn cho 6 người. | — |
| 5 | Principal | Shabu Ssam BBQ Restaurant | Lẩu và các combo thịt, hải sản thuận tiện để ăn chung; có ghi nhận phục vụ nhóm và phòng riêng. | Một khách phản ánh có tóc trong ramen; kết quả xử lý khiếu nại chưa rõ. | Chưa xác nhận sân thượng, tầm nhìn ra biển và bàn cho 6 người. | — |
| 6 | Principal | Kerala Palace Authentic Indian Restaurant | Nhà hàng Ấn gần nhất trong danh sách, cách 0,3 km; có lựa chọn chay và được ghi nhận phục vụ nhóm. | Một khách phản ánh phải xếp hàng lâu khi quán đông. | Chưa xác nhận sân thượng, tầm nhìn ra biển và bàn cho 6 người. | — |
| 7 | Principal | Barrique Nha Trang | Lựa chọn món Pháp cho bữa tối thư thái, được khen về chế biến và không gian; cách 0,7 km. | — | Chưa xác nhận sân thượng, tầm nhìn ra biển và khả năng xếp bàn cho 6 người. | — |
| 8 | Alternative | I Restaurant | Phương án bổ sung với thực đơn hải sản và sân thượng, cách 0,6 km; có ghi nhận phục vụ nhóm. | Hai khách riêng biệt phản ánh mực chưa được làm sạch; cũng có phản ánh riêng về hải sản chưa chín kỹ. | Chưa xác nhận tầm nhìn ra biển và bàn cho 6 người. | — |
| 9 | Alternative | Bottega 26 | Phương án bổ sung kiểu Ý với pizza và sân thượng; có ghi nhận phục vụ nhóm, cách 0,6 km. | Một số khách nhận xét món mì thiếu hương vị. | Chưa xác nhận tầm nhìn ra biển và bàn cho 6 người. | — |
| 10 | Alternative | Mai Hương Restaurant - Nha Trang | Phương án bổ sung cho nhóm thích hải sản; khách khen nhiều món tươi và quán có ghi nhận phục vụ nhóm. | Một khách phản ánh nhạc quá lớn. | Chưa xác nhận sân thượng, tầm nhìn ra biển và bàn cho 6 người. | — |

## Fichiers

Le [JSON détaillé](campagne-terra-multicriteres.json) contient les 6 résultats, les candidats, les mesures et les empreintes de contrôle. Les identifiants sont propres à chaque scénario. Le texte du modèle est reproduit après filtrage des données sensibles.

Les 18 tests techniques locaux ont réussi. La campagne a utilisé une route temporaire protégée dans la fonction de test. Les contrôles de fermeture figurent dans le JSON.
