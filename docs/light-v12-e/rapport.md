# Helpeat · Présélection Light V12 E

La version E est testée sur la branche locale `test-light-v12-e`, à partir de D (`6b35fc1`, déploiement D `b27db51`). Le moteur reste GPT-6.1 Terra avec un niveau de raisonnement Medium et un maximum de 20 candidats. L’activation E est réservée au gestionnaire du canal de test.

## Recherche publique n°47

Le journal du 11 décembre enregistre 11 candidats préparés, 10 recommandations renvoyées et un appel Terra de 17,280 s sur un total de 21,640 s. Les valeurs sont `source=ai`, `cache_hit=false` et `sent_to_ai=true`. L’exécution associée enregistre 9 040 tokens entrants, 0 token lu dans le cache fournisseur, 9 037 tokens écrits dans le cache de 30 minutes, 1 237 tokens sortants dont 435 de raisonnement et 0,01748425 USD estimé.

Le premier rapport avait interprété à tort le relevé de la lecture du catalogue. Le champ `d_publication_hit=true` indique la réutilisation de la publication du catalogue. Le cache des recommandations et le cache d’entrée de Terra sont deux mécanismes distincts. Une seule entrée d’audit correspond à cet identifiant d’exécution. L’heure de visite enregistrée est 19 h au Vietnam. Le texte saisi et la position exacte restent inconnus dans le journal. La simulation utilise la demande fournie dans le ticket et une zone manuelle Nha Trang pour deux personnes à 19 h.

Le calcul hors ligne compare D et E sur le même export en lecture seule du catalogue commun, daté du 11 décembre 2026 à 08 h 38 au Vietnam. L’export comprend 121 lignes et 118 clés d’établissement distinctes selon la règle de déduplication du moteur. Le périmètre des 109 établissements de l’audit antérieur diffère de celui de cet export. Le fichier [comparaison.json](./comparaison.json) conserve son empreinte et les décisions détaillées.

## Règles de décision

- Un critère clair filtre la présélection. Un souhait marqué « si possible » favorise les preuves positives et laisse éligibles les établissements dont le critère reste à vérifier. Une exigence obligatoire requiert une preuve suffisante. « Không cần máy lạnh » lève le critère et « Không muốn nhạc sống » demande une preuve explicite d’absence.
- E distingue confirmé, inconnu, contredit et preuves contradictoires. Il conserve la source, le sens, la date disponible et la portée temporelle. La note globale et les appréciations sur le personnel ne prouvent pas l’ambiance. Un nom de menu ou la proximité de la plage ne prouve pas une vue.
- Les déclarations enregistrées dans la fiche Google Maps restent attribuées à la fiche. E utilise le dernier rapport HOME Reviews valide disponible pour tous les critères, y compris `CORPUS_CHANGED` lorsqu’il est admissible. La date et la source restent informatives. L’ancienneté du rapport ne filtre ni ne pondère les preuves. Une observation renseigne la situation décrite dans les avis analysés à la date du rapport. Une portée horaire explicitement indiquée dans un avis reste prise en compte.
- Un horaire d’ouverture et un programme de musique live sont deux informations distinctes. Une fiche qui indique de la musique live reste admissible pour une préférence générale, avec une mention de vérification. Sur cet instantané, aucun programme ne permet d’établir qu’un concert aura lieu à l’heure choisie.
- Les critères pratiques se cumulent avec les preuves culinaires D, les filtres géographiques et les horaires. Lorsque seuls des choix principaux satisfont la demande, E peut en afficher jusqu’à dix au lieu de remplir un groupe d’alternatives avec des restaurants non documentés.
- Les justifications E utilisent le titre officiel du seul restaurant sélectionné, en conservant le masquage des contacts et des noms de personnes dans le reste du texte. Les rapports complets conservent leurs protections habituelles.

## Performance et validation

La projection E construit les preuves à partir des fiches et rapports déjà chargés. Elle n’ajoute aucune requête Supabase. La comparaison mesure la présélection avec compilation à la demande et avec le lot de preuves déjà précalculé, hors construction du lot. Ce précalcul s’applique à l’instantané qui l’a produit. Sa persistance dans le catalogue Supabase reste à valider avant tout déploiement.

Le cache isolé est `compact_v1:menu-v14-e-2`. Les niveaux de preuve effectivement transmis, les candidats, le contexte et le document de réponse font partie de l’identité de la recherche. Les mesures de tokens dans la simulation sont des estimations locales `o200k_base` des instructions, des données et du schéma de réponse. Les octets correspondent à la requête fournisseur JSON. Pour une recherche vide de candidats, la requête serait omise. Les durées de présélection sont des médianes locales.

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

La construction en mémoire du lot de preuves a pris 908,48 ms pour 121 lignes. Les durées de présélection sont des médianes sur trois passages par configuration. Le recalcul sans seuil donne les mêmes états de preuve, les mêmes candidats et le même ordre sur les 18 scénarios de cet instantané.

| Recherche | Candidats D / E | Présélection D / E en ms | E avec preuves précalculées en ms | Requête D / E en octets | Tokens estimés D / E |
|---|---:|---:|---:|---:|---:|
| Nhà hàng ấm cúng | 11 / 19 | 430,77 / 470,73 | 145,41 | 33 866 / 85 754 | 9 020 / 24 021 |
| Nhà hàng yên tĩnh | 10 / 9 | 463,99 / 435,56 | 135,46 | 43 439 / 40 329 | 11 383 / 10 846 |
| Nhà hàng lãng mạn | 11 / 3 | 495,76 / 422,63 | 137,01 | 33 867 / 18 041 | 9 020 / 4 948 |
| Nhà hàng view biển | 1 / 1 | 493,94 / 430,74 | 130,87 | 8 932 / 9 739 | 1 972 / 2 081 |
| Nhà hàng có phòng riêng | 9 / 9 | 522,82 / 437,39 | 141,81 | 37 254 / 38 830 | 10 368 / 10 817 |
| Nhà hàng có máy lạnh | 3 / 3 | 485,65 / 435,03 | 135,65 | 15 960 / 17 956 | 3 968 / 4 403 |
| Hải sản tươi, không gian ấm cúng | 5 / 2 | 212,67 / 192,92 | 155,12 | 21 161 / 14 879 | 5 731 / 3 733 |
| Tôm nướng, nhà hàng yên tĩnh | 9 / 4 | 214,85 / 218,2 | 163,52 | 36 096 / 23 595 | 9 793 / 6 166 |
| Không cần máy lạnh | 11 / 11 | 455,4 / 496,57 | 205,11 | 33 869 / 33 869 | 9 017 / 9 017 |
| Không muốn nhạc sống | 0 / 0 | 476,81 / 427,19 | 131,63 | 0 / 0 | 0 / 0 |
| Restaurant chaleureux | 11 / 19 | 479,51 / 464,68 | 167,65 | 33 866 / 85 726 | 9 015 / 24 008 |
| Restaurant calme, terrasse si possible | 11 / 9 | 610,37 / 508,66 | 165,1 | 33 883 / 41 074 | 9 019 / 11 074 |
| Salle privée obligatoire | 9 / 9 | 529,12 / 525,19 | 168,41 | 37 251 / 38 754 | 10 365 / 10 787 |
| Nhà hàng có nhạc sống | 6 / 6 | 547,27 / 528,07 | 163,91 | 27 559 / 28 815 | 7 686 / 8 023 |
| Nhạc sống bắt buộc | 6 / 0 | 533,9 / 478,69 | 150,45 | 27 557 / 0 | 7 685 / 0 |
| Pizza | 6 / 6 | 246,15 / 233,47 | 178,35 | 23 850 / 23 850 | 6 059 / 6 059 |
| Nhà hàng bất kỳ | 11 / 11 | 544,72 / 570,27 | 215,77 | 33 866 / 33 866 | 9 018 / 9 018 |
| Sans texte | 11 / 11 | 532,27 / 535,44 | 201,6 | 33 845 / 33 845 | 9 012 / 9 012 |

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

**Résultat technique** · 162 tests réussis sur neuf fichiers, dont les 81 tests de la base D et 25 tests E. Le contrôle de types des deux points d’entrée Edge a également réussi.

## Benchmark réel Terra Medium

Dix réponses sur dix ont été validées, pour 0,16617445 USD estimé. La réserve de départ était de 0,449413 USD. Le contrôle avant chaque envoi a culminé à 0,202877 USD sur un plafond de 0,50 USD. Aucun appel n’a été relancé. Le détail de facturation par appel est indisponible. [Tarifs GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

La lecture commune du catalogue figé a pris 48,29 ms, hors reconstruction D de 841,42 ms et construction E des preuves de 1 188,08 ms. Le temps total comprend la lecture commune, la présélection et l’aller-retour jusqu’à la passerelle de test. Les valeurs représentent ce banc d’essai local et distant. Les deux requêtes témoins sans critère sont identiques octet pour octet.

| Appel | Candidats → résultats | Présélection (ms) | IA (s) | Total (s) | Entrée | Cache lu | Sortie | Raisonnement | Coût estimé (USD) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1-D | 11 → 10 | 616,51 | 21,507 | 22,289 | 8 975 | 0 | 1 266 | 461 | 0,017548 |
| 1-E | 19 → 10 | 164,12 | 20,558 | 21,082 | 23 976 | 0 | 1 273 | 310 | 0,03633425 |
| 2-D | 10 → 7 | 447,22 | 19,938 | 20,542 | 11 338 | 0 | 1 115 | 431 | 0,01974675 |
| 2-E | 9 → 9 | 134,56 | 19,17 | 19,467 | 10 801 | 0 | 1 321 | 351 | 0,0201055 |
| 3-D | 5 → 5 | 191,43 | 15,791 | 16,145 | 5 686 | 0 | 926 | 324 | 0,01173675 |
| 3-E | 2 → 2 | 143,7 | 9,167 | 9,493 | 3 688 | 0 | 554 | 263 | 0,00737925 |
| 4-D | 9 → 7 | 215,09 | 21,904 | 22,288 | 9 748 | 0 | 1 162 | 453 | 0,01799425 |
| 4-E | 4 → 4 | 143,87 | 12,008 | 12,31 | 6 121 | 0 | 771 | 277 | 0,0115055 |
| 5-D | 11 → 10 | 435,22 | 17,476 | 18,066 | 8 967 | 0 | 1 122 | 311 | 0,016818 |
| 5-E | 11 → 10 | 175,01 | 20,943 | 21,292 | 8 967 | 8 964 | 1 311 | 460 | 0,0070062 |

Sur les quatre demandes avec critères, 25 recommandations E sur 25 sont étayées sur tous les critères, contre 16 sur 29 pour D. Les 146 suggestions de plats existent dans leurs menus respectifs. Les recherches culinaires ont conservé la correspondance avec le plat ou la spécialité demandée. Les réserves présentes dans les requêtes D et E sont identiques pour les 30 paires candidat-scénario communes. Les justifications de Terra en reprennent une sélection.

Le seul cache d’entrée lu pendant la campagne est celui de l’appel 5-E, avec 8 964 tokens sur 8 967. E coûte 0,07532450 USD sur les quatre scénarios avec critères, contre 0,06702575 USD pour D. La recherche chaleureuse explique l’augmentation en proposant davantage de candidats documentés à Terra. Le coût total E des cinq recherches bénéficie de la lecture du cache fournisseur sur le témoin. [Fonctionnement du cache d’entrée OpenAI](https://developers.openai.com/api/docs/guides/prompt-caching)

Seule la passerelle de benchmark existante a été activée pour les dix requêtes autorisées. Sa remise en état désactivé a été vérifiée par une réponse HTTP 410. Les versions publiques Helpeat, Daily et HOME Reviews sont identiques avant et après la campagne.
