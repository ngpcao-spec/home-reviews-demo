# Helpeat — Activation du lecteur Storage public

Le 22 décembre 2026, la recherche publique est passée sur **Storage**. La PWA habituelle utilise le même accès Google et la route `restaurant-light-v12-test/public`. Le seul compte pilote a été retiré de l’autorisation de l’ancien point d’accès de recette. Les anciens liens ouvrent le parcours public et retrouvent l’historique enregistré du pilote quand il est disponible. [Ouvrir Helpeat](https://ngpcao-spec.github.io/helpeat/#outing)

## Révisions publiées

| Composant | Révision vérifiée |
|---|---|
| Route Edge publique | `restaurant-light-v12-test` v17, `e3c971e8a27ee799d12523aa3306ab7770d725b4f94539df34d70fc928a9fed2` |
| Code serveur | `91049a69a6589612d29e9f8c662816b8ff465f5f` |
| PWA | `662c61454e54b7e8a99a2d3dd8b2a0ece49ba00f`, GitHub Pages réussi |
| Service worker servi | `f949989e535476dc`, après `9f8b7e52fa270801` |
| Publication V14 active | `5bcb0eea-e1a4-4806-9d9e-c71b7aef7daa`, 255 établissements en FR et VI |
| Préparateur | Worker v5, job 59 `* 17-22 * * *` GMT, soit 00 h 00–06 h 00 au Vietnam |

[Déploiement GitHub Pages](https://github.com/ngpcao-spec/helpeat/actions/runs/51060542951) · [Catalogue initial](helpeat-storage-initialisation-jour-2026-12-22.md)

## Recette de production depuis la PWA ordinaire

Recherche n°83 le 22 décembre à 19 h 46 au Vietnam. Depuis « Đi ăn cùng nhau », la session Google réelle a lancé « Nhà hàng chay » pour deux personnes, à Cam Lâm, le 23 décembre à 19 h 00. Le rejeu préalable sur le même instantané avait confirmé qu’un établissement serait lu dans l’index et qu’aucun candidat ne satisferait la spécialisation demandée. La PWA a affiché l’absence de restaurant éligible.

| Mesure journalisée | Résultat |
|---|---:|
| Source du catalogue | `storage` |
| Identifiant de publication | `5bcb0eea-e1a4-4806-9d9e-c71b7aef7daa` |
| Lecture des fragments Storage | 704,3 ms |
| Exécution SQL résiduelle, contrôle d’invalidation inclus | 418,8 ms |
| Volume transféré | 241 141 octets, dont 239 341 octets Storage |
| Durée IA | 0 ms |
| Coût IA | 0 USD |
| Temps total côté Edge, écriture de l’audit incluse | 2 001 ms |

Trace `8d2e569b-c0dc-4d44-accf-af3dcc6a4df2`. La durée Storage mesure l’attente des fragments et leur décodage dans Edge. Le temps SQL mesure l’exécution en base, indépendamment du temps de transport des RPC. Le bucket est privé et le serveur revérifie les invalidations avant de rendre les résultats. L’accès sans session a répondu HTTP 401, avec HTTP 204 pour la prérequête CORS. [Mesure SQL du contrôle d’invalidation](../../scripts/sql/helpeat-outing-storage-check-timing.sql)

## PWA, historique et périmètre

- Chrome a d’abord affiché l’ancienne version déjà en cache. Le bouton « Cập nhật Helpeat » a chargé le nouveau bundle, puis la recherche et ses paramètres ont été restaurés après rechargement. Le manifeste conserve son URL de démarrage et le service worker conserve le cache précédent pendant la transition. La vérification s’est déroulée dans Chrome sur ordinateur. Le comportement de l’installation physique sur iPhone reste à confirmer.
- Une session antérieure sans identifiant de publication peut continuer sur l’ancien lecteur avec ses exclusions. Une session Storage envoie sa publication à chaque « Tìm quán khác ». Les recherches neuves passent par Storage. Les deux historiques conservés par session restent accessibles lorsqu’ils existent. Le parcours Daily, la carte et la géolocalisation reprennent la version précédemment publiée.
- Les 163 tests serveur et les 118 tests PWA ont réussi. Les 12 scénarios archivés ont vérifié l’équivalence des candidats, des classements, des preuves et du prompt E sur le lecteur préparé. Terra Medium conserve ses paramètres. La recette a déclenché zéro appel IA payant.
- Les 43 tâches Cron correspondent aux définitions du précontrôle, dont le job 59. Le compteur du préparateur est resté à 108 et le cycle compte une seule publication. Les versions de Daily et de la recherche HOME Reviews restent v19 et v8. L’intervention a concerné la route publique et son client PWA sur le projet Pro Nano.

## Retour arrière

L’archive locale `edge-v16-rollback.json` conserve les fichiers, le point d’entrée et la configuration de la révision Edge v16, d’empreinte `39fc91406372c355d41f430db51a4850666e0e44a367017e057b0db28126b72c`. Redéployer cette archive sur `restaurant-light-v12-test` rétablit l’ancien lecteur sur l’URL publique. En cas de régression propre à la PWA, rétablir le contenu de `045ed15fec254b0ed63ff04373fffa8628c02355` par le workflow Pages. La publication Storage et le préparateur peuvent continuer à fonctionner pendant ce retour arrière.
