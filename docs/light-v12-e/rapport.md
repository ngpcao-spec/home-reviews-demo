# Helpeat · Présélection Light V12 E

La version E est testée sur la branche locale `test-light-v12-e`, à partir de D (`6b35fc1`, déploiement D `b27db51`). Le moteur reste GPT-6.1 Terra avec un niveau de raisonnement Medium et un maximum de 20 candidats. L’activation E est disponible dans le gestionnaire du canal de test. Aucun appel IA payant ni déploiement n’a été effectué.

## Recherche publique n°47

Le journal du 11 décembre enregistre 11 candidats préparés, 10 recommandations renvoyées et une réponse issue du cache. L’heure de visite enregistrée est 19 h au Vietnam. Le texte saisi et la position exacte restent inconnus dans le journal. La simulation utilise la demande fournie dans le ticket et une zone manuelle Nha Trang pour deux personnes à 19 h.

Le calcul hors ligne compare D et E sur le même export en lecture seule du catalogue commun, daté du 11 décembre 2026 à 08 h 38 au Vietnam. L’export comprend 121 lignes et 118 clés d’établissement distinctes selon la règle de déduplication du moteur. Le périmètre des 109 établissements de l’audit antérieur diffère de celui de cet export. Le fichier [comparaison.json](./comparaison.json) conserve son empreinte et les décisions détaillées.

## Règles de décision

- Un critère clair filtre la présélection. Un souhait marqué « si possible » favorise les preuves positives et laisse éligibles les établissements dont le critère reste à vérifier. Une exigence obligatoire requiert une preuve suffisante. « Không cần máy lạnh » lève le critère et « Không muốn nhạc sống » demande une preuve explicite d’absence.
- E distingue confirmé, inconnu, contredit et preuves contradictoires. Il conserve la source, le sens, la date disponible et la portée temporelle. La note globale et les appréciations sur le personnel ne prouvent pas l’ambiance. Un nom de menu ou la proximité de la plage ne prouve pas une vue.
- Les déclarations enregistrées dans la fiche Google Maps restent attribuées à la fiche. Les observations HOME Reviews s’appuient sur les rapports validés par le moteur, y compris `CORPUS_CHANGED` lorsqu’il est admissible. E utilise les rapports de 90 jours ou moins pour confirmer un critère. Les rapports plus anciens restent consultables dans l’audit. Le seuil de 90 jours est un choix de cette version de test. Une observation renseigne la situation décrite dans les avis analysés à la date du rapport.
- Un horaire d’ouverture et un programme de musique live sont deux informations distinctes. Une fiche qui indique de la musique live reste admissible pour une préférence générale, avec une mention de vérification. Sur cet instantané, aucun programme ne permet d’établir qu’un concert aura lieu à l’heure choisie.
- Les critères pratiques se cumulent avec les preuves culinaires D, les filtres géographiques et les horaires. Lorsque seuls des choix principaux satisfont la demande, E peut en afficher jusqu’à dix au lieu de remplir un groupe d’alternatives avec des restaurants non documentés.
- Les justifications E utilisent le titre officiel du seul restaurant sélectionné, en conservant le masquage des contacts et des noms de personnes dans le reste du texte. Les rapports complets conservent leurs protections habituelles.

## Performance et validation

La projection E construit les preuves à partir des fiches et rapports déjà chargés. Elle n’ajoute aucune requête Supabase. La comparaison mesure la présélection avec compilation à la demande et avec le lot de preuves déjà précalculé, hors construction du lot. Ce précalcul s’applique à l’instantané qui l’a produit. Sa persistance dans le catalogue Supabase reste à valider avant tout déploiement.

Le cache isolé est `compact_v1:menu-v14-e-1`. Les niveaux de preuve effectivement transmis, les candidats, le contexte et le document de réponse font partie de l’identité de la recherche. Les mesures de tokens sont des estimations locales `o200k_base` des instructions, des données et du schéma de réponse. Les octets correspondent à la requête fournisseur JSON. Pour une recherche vide de candidats, la requête serait omise. Les durées sont des médianes locales. Le classement final par Terra, son temps de réponse et sa facture restent à mesurer lors du benchmark autorisé.

Les tests comparent notamment la neutralité de `Không cần máy lạnh`, des recherches générales et de `Pizza`. L’ordre, les groupes, les menus et la requête complète adressée au fournisseur sont identiques à D pour ces recherches. Les tests de sécurité vérifient que le canal public reste sur D et que les contacts et noms de personnes restent masqués dans les justifications. Helpeat Daily et l’interface utilisateur HOME Reviews n’ont subi aucune modification.

La commande ci-dessous reproduit la comparaison depuis le dépôt avec l’instantané privé de l’audit D.

```powershell
node scripts/compare-light-v12-e.ts supabase/.temp/light-v12-d-snapshot.json docs/light-v12-e/comparaison.json
```

## Cas principal · Nhà hàng ấm cúng

| Établissement | Décision E | Preuve déterminante |
|---|---|---|
| Barrique Nha Trang | Retenu | Rapport HOME Reviews du 8 novembre. Les avis décrivent un espace chaleureux et une ambiance propice à la conversation. |
| Shabu Ssam BBQ Restaurant | Retenu | Caractéristique Google Maps `cozy` et observations HOME Reviews sur l’espace chaleureux. |
| Kerala Palace Authentic Indian Restaurant | Retenu | Caractéristique `cozy` et rapport décrivant un espace chaleureux et une atmosphère détendue. |
| Nhà hàng Green Home | Retenu une fois | Caractéristique `cozy` enregistrée. Déduplication des deux fiches représentant le même lieu. |
| Goen Restaurant | Retenu | Caractéristique Google Maps `cozy` enregistrée, datée du 28 octobre dans la fiche liée au rapport. |
| MaXi’s | Retenu | Caractéristique `cozy` et rapport sur l’espace chaleureux, l’éclairage et la climatisation. |
| Tiệm Phở Khói | Retenu | Rapport HOME Reviews du 2 décembre au Vietnam. Un avis décrit l’espace comme calme et chaleureux. |
| Stockholm Bistro | Retenu | Caractéristique Google Maps `cozy` datée du 28 octobre dans la fiche liée au rapport. |
| Hủ Tiếu Châu Linh, Bún Riêu Cô Hai et Nhà hàng Cảm Động | Écartés | Aucune preuve exploitable d’une ambiance chaleureuse dans l’instantané. |
| Norden Steakhouse | Écarté | Ambiance chaleureuse inconnue. Le signalement d’un bruit de bar qui troublait la tranquillité constitue une réserve pour la recherche de calme. |
| Bếp Nhà Thu | Écarté | La présélection D le retenait sur la recherche de découverte. E ne dispose pas de preuve d’ambiance chaleureuse. |

Hủ Tiếu Châu Linh, Bún Riêu Cô Hai, Nhà hàng Cảm Động et Norden Steakhouse figuraient tous dans les 10 recommandations publiques de la recherche n°47. Bếp Nhà Thu figurait parmi les 11 candidats, avant l’étape de recommandation.

## Mesures par scénario

La construction en mémoire du lot de preuves a pris 1 597,81 ms pour 121 lignes. Les mesures de présélection sont des médianes sur 3 passages par configuration.

| Recherche | Candidats D / E | Présélection D / E en ms | E avec preuves précalculées en ms | Requête D / E en octets | Tokens estimés D / E |
|---|---:|---:|---:|---:|---:|
| Nhà hàng ấm cúng | 11 / 19 | 773,59 / 762,6 | 252,71 | 33 866 / 85 754 | 9 020 / 24 021 |
| Nhà hàng yên tĩnh | 10 / 9 | 518,59 / 502,97 | 156,78 | 43 439 / 40 329 | 11 383 / 10 846 |
| Nhà hàng lãng mạn | 11 / 3 | 516,96 / 474,34 | 151,37 | 33 867 / 18 041 | 9 020 / 4 948 |
| Nhà hàng view biển | 1 / 1 | 556,84 / 468,33 | 148,2 | 8 932 / 9 739 | 1 972 / 2 081 |
| Nhà hàng có phòng riêng | 9 / 9 | 560,52 / 509,46 | 166,81 | 37 254 / 38 830 | 10 368 / 10 817 |
| Nhà hàng có máy lạnh | 3 / 3 | 524,99 / 519,61 | 152,03 | 15 960 / 17 956 | 3 968 / 4 403 |
| Hải sản tươi, không gian ấm cúng | 5 / 2 | 260,91 / 201,03 | 175,35 | 21 161 / 14 879 | 5 731 / 3 733 |
| Tôm nướng, nhà hàng yên tĩnh | 9 / 4 | 292,84 / 257,59 | 171,83 | 36 096 / 23 595 | 9 793 / 6 166 |
| Không cần máy lạnh | 11 / 11 | 549,05 / 564,65 | 218,49 | 33 869 / 33 869 | 9 017 / 9 017 |
| Không muốn nhạc sống | 0 / 0 | 513,76 / 476,54 | 154,78 | 0 / 0 | 0 / 0 |
| Restaurant chaleureux | 11 / 19 | 577,88 / 592,56 | 195,88 | 33 866 / 85 726 | 9 015 / 24 008 |
| Restaurant calme, terrasse si possible | 11 / 9 | 536,82 / 533,24 | 181,72 | 33 883 / 41 074 | 9 019 / 11 074 |
| Salle privée obligatoire | 9 / 9 | 504,98 / 490,13 | 163,97 | 37 251 / 38 754 | 10 365 / 10 787 |
| Nhà hàng có nhạc sống | 6 / 6 | 552,89 / 488,52 | 161,55 | 27 559 / 28 815 | 7 686 / 8 023 |
| Nhạc sống bắt buộc | 6 / 0 | 488,43 / 476,86 | 145,84 | 27 557 / 0 | 7 685 / 0 |
| Pizza | 6 / 6 | 245,15 / 235,52 | 184,2 | 23 850 / 23 850 | 6 059 / 6 059 |
| Nhà hàng bất kỳ | 11 / 11 | 536,32 / 551,46 | 204,37 | 33 866 / 33 866 | 9 018 / 9 018 |
| Sans texte | 11 / 11 | 517,05 / 534,87 | 207,89 | 33 845 / 33 845 | 9 012 / 9 012 |

Pour « Nhà hàng ấm cúng », les 19 candidats E disposent chacun d’au moins une preuve exploitable. Terra pourrait en sélectionner jusqu’à 10. Des candidats supplémentaires et leurs menus complets expliquent le passage de 9 020 à 24 021 tokens estimés. Les deux demandes qui combinent cuisine et ambiance réduisent le nombre de candidats et la taille de la requête.

## Restaurants retenus et écarts avec D

Le fichier [comparaison.json](./comparaison.json) détaille les listes D et E, les quatre états, les sources datées, les extraits de rapports et les motifs d’écartement pour chaque ligne du catalogue.

| Recherche | Candidats E | Candidats D écartés par E |
|---|---|---|
| Nhà hàng ấm cúng | Barrique Nha Trang, Shabu Ssam BBQ Restaurant, Kerala Palace Authentic Indian Restaurant, Nhà hàng Green Home, Goen Restaurant, MaXi's, Tiệm Phở Khói - Steamy Pho Restaurant, Stockholm Bistro & Co-working · Coworking Space in Nha Trang, OPTIMIST Casual Cafe, Mai Hương Restaurant - Nha Trang, Nhà hàng Nha Trang xưa, Mắm Restaurant - Hidden Vietnamese Flavors, TITO restaurant, K.HOUSE Restaurant, Little Corner Restaurant, Bottega 26, I Restaurant, Smoky Pit_Meat Restaurant Texas BBQ, A Phát Restaurant | Bún Riêu Cô Hai, HỦ TIẾU CHÂU LINH, NHÀ HÀNG CẢM ĐỘNG, Bếp Nhà Thu, Norden Steakhouse (preuve insuffisante) |
| Nhà hàng yên tĩnh | Barrique Nha Trang, Kerala Palace Authentic Indian Restaurant, Nhà hàng Green Home, MaXi's, Tiệm Phở Khói - Steamy Pho Restaurant, Mắm Restaurant - Hidden Vietnamese Flavors, Pinsa De Roma, Little Corner Restaurant, I Restaurant | Stockholm Bistro & Co-working · Coworking Space in Nha Trang, OPTIMIST Casual Cafe (preuves contradictoires)<br>Norden Steakhouse (critère contredit) |
| Nhà hàng lãng mạn | Stockholm Bistro & Co-working · Coworking Space in Nha Trang, Nhà hàng Nha Trang xưa, Mắm Restaurant - Hidden Vietnamese Flavors | Bún Riêu Cô Hai, HỦ TIẾU CHÂU LINH, Barrique Nha Trang, Kerala Palace Authentic Indian Restaurant, Goen Restaurant, MaXi's, NHÀ HÀNG CẢM ĐỘNG, Bếp Nhà Thu, Norden Steakhouse, Mai Hương Restaurant - Nha Trang (preuve insuffisante) |
| Nhà hàng view biển | The Home Pizza Nha Trang | K.HOUSE Restaurant (preuve insuffisante) |
| Nhà hàng có phòng riêng | Shabu Ssam BBQ Restaurant, Kerala Palace Authentic Indian Restaurant, Nhà hàng Green Home, MaXi's, Stockholm Bistro & Co-working · Coworking Space in Nha Trang, Norden Steakhouse, Nhà hàng Nha Trang xưa, Mắm Restaurant - Hidden Vietnamese Flavors, Bottega 26 | Aucun |
| Nhà hàng có máy lạnh | Nhà hàng Green Home, MaXi's, TITO restaurant | TITO restaurant (fiche dupliquée) |
| Hải sản tươi, không gian ấm cúng | Mai Hương Restaurant - Nha Trang, I Restaurant | Nhà hàng hải sản JJ Seafood, Luong Son Cang Restaurant, Quán Hải Sản Thanh Sương (preuve insuffisante) |
| Tôm nướng, nhà hàng yên tĩnh | Nhà hàng Green Home, Tiệm Phở Khói - Steamy Pho Restaurant, Little Corner Restaurant, I Restaurant | Goen Restaurant, Nhà hàng hải sản JJ Seafood, Luong Son Cang Restaurant, Quán Quê Hương, Johnny Steak House 1 (preuve insuffisante) |
| Không cần máy lạnh | Bún Riêu Cô Hai, HỦ TIẾU CHÂU LINH, Barrique Nha Trang, Kerala Palace Authentic Indian Restaurant, Goen Restaurant, MaXi's, NHÀ HÀNG CẢM ĐỘNG, Stockholm Bistro & Co-working · Coworking Space in Nha Trang, Bếp Nhà Thu, Norden Steakhouse, Mai Hương Restaurant - Nha Trang | Aucun |
| Không muốn nhạc sống | Aucun | Aucun |
| Restaurant chaleureux | Barrique Nha Trang, Shabu Ssam BBQ Restaurant, Kerala Palace Authentic Indian Restaurant, Nhà hàng Green Home, Goen Restaurant, MaXi's, Tiệm Phở Khói - Steamy Pho Restaurant, Stockholm Bistro & Co-working · Coworking Space in Nha Trang, OPTIMIST Casual Cafe, Mai Hương Restaurant - Nha Trang, Nhà hàng Nha Trang xưa, Mắm Restaurant - Hidden Vietnamese Flavors, TITO restaurant, K.HOUSE Restaurant, Little Corner Restaurant, Bottega 26, I Restaurant, Smoky Pit_Meat Restaurant Texas BBQ, A Phát Restaurant | Bún Riêu Cô Hai, HỦ TIẾU CHÂU LINH, NHÀ HÀNG CẢM ĐỘNG, Bếp Nhà Thu, Norden Steakhouse (preuve insuffisante) |
| Restaurant calme, terrasse si possible | Kerala Palace Authentic Indian Restaurant, MaXi's, Tiệm Phở Khói - Steamy Pho Restaurant, Mắm Restaurant - Hidden Vietnamese Flavors, Little Corner Restaurant, I Restaurant, Barrique Nha Trang, Nhà hàng Green Home, Pinsa De Roma | Bún Riêu Cô Hai, HỦ TIẾU CHÂU LINH, Goen Restaurant, NHÀ HÀNG CẢM ĐỘNG, Bếp Nhà Thu, Mai Hương Restaurant - Nha Trang (preuve insuffisante)<br>Stockholm Bistro & Co-working · Coworking Space in Nha Trang (preuves contradictoires)<br>Norden Steakhouse (critère contredit) |
| Salle privée obligatoire | Shabu Ssam BBQ Restaurant, Kerala Palace Authentic Indian Restaurant, Nhà hàng Green Home, MaXi's, Stockholm Bistro & Co-working · Coworking Space in Nha Trang, Norden Steakhouse, Nhà hàng Nha Trang xưa, Mắm Restaurant - Hidden Vietnamese Flavors, Bottega 26 | Aucun |
| Nhà hàng có nhạc sống | Mai Hương Restaurant - Nha Trang, Nhà hàng Nha Trang xưa, Mắm Restaurant - Hidden Vietnamese Flavors, TITO restaurant, Bottega 26, I Restaurant | Aucun |
| Nhạc sống bắt buộc | Aucun | Mai Hương Restaurant - Nha Trang, Nhà hàng Nha Trang xưa, Mắm Restaurant - Hidden Vietnamese Flavors, TITO restaurant, Bottega 26, I Restaurant (preuve insuffisante) |

E retient les spécialistes Mai Hương et I Restaurant pour les fruits de mer en cadre chaleureux. Green Home reste éligible dans la recherche de crevettes grillées et d’un cadre calme grâce aux deux preuves distinctes. Goen sort de cette recherche combinée faute de preuve de calme. La règle D qui établit la présence du plat au menu reste intacte.

Pour la recherche de vue mer, le rapport du 26 novembre indique une vue depuis The Home Pizza Nha Trang. La source de K.HOUSE ne suffit pas au filtre E. Pour la recherche sans musique live, les données disponibles n’établissent l’absence de musique pour aucun établissement admissible à cet horaire.

**Résultat technique** · 162 tests réussis sur neuf fichiers, dont les 81 tests de la base D et 25 tests E. Le contrôle de types des deux points d’entrée Edge a également réussi. Aucun résultat d’IA réel n’a été utilisé pour évaluer la version E.
