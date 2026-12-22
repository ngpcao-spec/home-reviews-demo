# Helpeat — Installation du catalogue Storage sur Supabase Pro

**Le préparateur et le lecteur pilote sont installés en production.** Le premier amorçage des **255 établissements actifs** est programmé pour la nuit du 22 au 23 décembre 2026. Le contrôle de 14 h 49 au Vietnam compte zéro lot lancé et zéro publication. Le lien pilote est publié et son accès reste fermé jusqu’à la vérification du premier catalogue.

[Lien de recette Helpeat](https://ngpcao-spec.github.io/helpeat/?catalogue=storage#outing) · [Relevés JSON](helpeat-storage-production-pro-2026-12-22.json) · [Recette autonome sur la Micro de test](helpeat-recette-immediate-supabase-2026-12-22.md) · [Blocage précédemment observé sur Free](helpeat-storage-production-precontrole-2026-12-22.md)

## Contrôle après transfert

Le projet `ihuztjkblywzjdruusdj` est `ACTIVE_HEALTHY` dans l’organisation Pro. Le serveur utilise une instance **Nano, jusqu’à 500 Mo de RAM**, à Singapour. La puissance du serveur est identique au relevé précédent. [Infrastructure](https://supabase.com/dashboard/project/ihuztjkblywzjdruusdj/settings/infrastructure)

| Mesure | Résultat |
|---|---|
| PostgreSQL | 651 766 931 octets. Le disque provisionné totalise 2 Go, dont 0,92 Go occupé. Le plan inclut jusqu’à 8 Go de disque gp3. |
| CPU et mémoire | 8 % de CPU moyen et 63 % de mémoire moyenne sur une heure. |
| Solde Disk I/O | 96 % en moyenne sur une heure, 69 % sur 24 h. Le minimum sur sept jours est de 0 %. |
| Edge | 102 fonctions actives sur un plafond Pro de 1 000. La consommation d’organisation affichée est de 5 211 invocations sur 2 000 000. |
| Storage | 774 objets et 259 595 983 octets dans le projet avant installation. Le plan inclut 100 Go. |

Le tableau de bord d’organisation affiche 0,002 Go de Storage sur le nouveau cycle d’agrégation. Le relevé SQL décrit le volume des objets conservés par le projet immédiatement après le transfert. [Observabilité](https://supabase.com/dashboard/project/ihuztjkblywzjdruusdj/observability) · [Tarifs et franchises](https://supabase.com/pricing) · [Limites des fonctions Edge](https://supabase.com/docs/guides/functions/limits) · [Lecture du solde Disk I/O](https://supabase.com/docs/guides/platform/compute-and-disk)

## Composants et périmètre

- Les migrations ont installé la projection nationale indépendante, les manifestes régionaux, la file nocturne et les contrôles d’accès. Le bucket `helpeat-outing-regional-v2` est privé. Les seize nouveaux déclencheurs collectent les changements pour le préparateur.
- Le job **59** appelle le coordinateur chaque minute de **00 h 00 à 06 h 00 au Vietnam**. Le prochain créneau débute le 22 décembre à 17 h UTC. Le coordinateur part de huit établissements par lot et réserve une seule invocation à la fois. PostgreSQL et Edge vérifient chacun l’heure réelle. La qualification hors créneau a donné `daylight` côté SQL et HTTP **409** côté Edge. [Amorçage](../../scripts/sql/helpeat-outing-night-production-bootstrap.sql) · [Horaires](../../scripts/sql/helpeat-outing-night-production-enable.sql)
- `helpeat-outing-night-worker` **v1** prépare les fragments. `helpeat-outing-storage-pilot` **v1** vérifie la session Google, le compte autorisé et la présence d’une publication prête avant d’utiliser Storage. L’autorisation du seul compte pilote est enregistrée en position désactivée. Le test anonyme a reçu **401** et le registre d’accès reste privé. [Contrôle de l’accès pilote](../../scripts/sql/helpeat-outing-night-pilot-access.sql)
- Les 100 fonctions Edge existantes ont été comparées avant et après. La recherche publique sert toujours `restaurant-light-v12-test/public` **v16**, E Medium avec Terra Medium. Daily reste en **v19** et la recherche HOME Reviews en **v8**. Les empreintes, états et horaires des 42 tâches Cron existantes concordent avec le précontrôle. Le job 59 est l’unique ajout.
- La PWA `3d3838514d48f08db4e11f159394f958540cbe87` est publiée. Le service worker servi est `3c8d644690efd569`. La configuration de recette envoie les recherches vers la fonction pilote et conserve les exclusions et l’identifiant de publication dans un historique distinct. Le formulaire public ordinaire conserve sa route et son historique. [Déploiement GitHub Pages](https://github.com/ngpcao-spec/helpeat/actions/runs/51003186962)

## Contrôles et suite

**OK.** Helpeat et HOME Reviews ont répondu HTTP 200, et leurs prérequêtes CORS HTTP 204. Dans Chrome, la PWA déjà chargée a proposé sa mise à jour. La même session a ensuite affiché le refus d’accès sur le lien Storage et le formulaire complet sur la route publique ordinaire. Les tests locaux totalisent 160 tests serveur et 117 tests PWA. Les douze scénarios archivés ont conservé les candidats, les choix de plats et les prompts comparés avec Terra simulé.

**À vérifier après le passage naturel.** La publication FR et VI, les fragments privés, le nombre de fiches complet, les durées réelles de préparation, le rendu sur iPhone et l’ouverture du compte pilote restent à qualifier. Le contrôle de la recette est programmé à 01 h 05 puis, si nécessaire, à 06 h 05 au Vietnam. La préparation est exécutée par Supabase et le contrôle de recette reste indépendant. [SQL de vérification de la publication](../../scripts/sql/helpeat-outing-night-production-readout.sql)

Le déploiement a lancé zéro appel IA payant et zéro recherche réelle. Helpeat-Test et ses recettes programmées sont hors de ce déploiement. Aucune augmentation de la puissance du serveur n’a été effectuée.

## Retour arrière

Pour fermer le lecteur Storage, désactiver la seule ligne dans `helpeat_nightly.pilot`. La route publique E Medium v16 reste disponible à [l’adresse publique habituelle](https://ngpcao-spec.github.io/helpeat/#outing). La fermeture du pilote prend effet à la prochaine requête authentifiée.

Pour suspendre également la préparation, désactiver `helpeat_nightly.settings.enabled` et mettre en pause uniquement le job 59. Garder les fragments et les brouillons pendant l’analyse. Vérifier ensuite le refus de la route pilote et l’accès à la route publique. En cas de régression du client, republier le contenu de référence `13b29604f60879db2157cb4bdef5471885c87ad4`. Une bascule générale exige une validation explicite.
