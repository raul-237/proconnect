# Proconnect Plus Sales

- `mobile/` — Application React Native
- `admin/` — Interface React
- `backend/` — API Node.js avec Prisma
- `docs/` — Documentation

## Authentification web

Sur ce poste, lancer `cd backend && npm start` puis ouvrir http://localhost:5000. Le démarrage relance la base locale si son socket privé est configuré dans `.env`. Les données persistent dans `backend/.local/data`. Pour arrêter cette instance après le serveur, depuis backend, utiliser `"$(pg_config --bindir)/pg_ctl" -D .local/data stop`.

Pour une installation neuve, installer les dépendances avec `npm ci` dans admin puis backend. Configurer backend/.env à partir de .env.example. Fournir une URL PostgreSQL valide puis lancer `npm run db:migrate` dans backend. Pour utiliser PostgreSQL local sous Linux, lancer `npm run db:local` puis renseigner `postgresql://UTILISATEUR_SYSTEME@localhost/proconnect?host=CHEMIN_ABSOLU_BACKEND/.local` avant la migration.

L’inscription crée un compte client et sa fiche. Une connexion remplace la session précédente. La session dure 8 heures, ou 30 jours avec « Se souvenir de moi ».

Sans SMTP en développement, ouvrir le dernier fichier texte de `backend/.local/mail/` et copier le lien dans le navigateur. Chaque fichier porte l’empreinte de l’adresse e-mail. Le lien expire après 15 minutes et devient inutilisable dès le changement de mot de passe. Garder ce répertoire privé.

Pour envoyer les liens par e-mail, définir SMTP_URL, MAIL_FROM et APP_URL (origine HTTPS sans barre finale) puis redémarrer. En production, configurer aussi NODE_ENV=production, JWT_SECRET et un accès HTTPS. Les sessions utilisent un cookie opaque. Aucun lien de récupération local en production.

## Catalogue de téléphones

Après installation, appliquer les migrations avec `npm run db:migrate` et générer le client avec `npx prisma generate` dans backend. Démarrer avec `npm start`. La page `/products` affiche les annonces publiées aux clients connectés.

Pour accorder les droits d’administration depuis le serveur, vérifier au préalable l’identité du titulaire du compte inscrit. Lancer depuis backend `npm run admin -- adresse@example.com` en remplaçant l’adresse. Le titulaire devra se reconnecter. La connexion ouvre alors le tableau de bord.

Un téléphone possède un prix entier en FCFA, une garantie en mois et un emplacement de stock. Chaque variation de quantité est journalisée. Désactiver masque la fiche aux clients. Supprimer retire définitivement la fiche de l’interface et conserve l’historique en base. Les médias sont servis après contrôle des droits. Sauvegarder `backend/.local/products/` avec PostgreSQL.

Les tests de `backend/tests/products.cjs` utilisent playwright-core et Chrome, avec une base de test migrée et vide dont le nom suit le format pc_test_ suivi de chiffres. Ils ne doivent être exécutés que sur une base jetable.

## Stocks

Dans le catalogue administrateur, ouvrir **Stocks**. Pour ajouter un second emplacement, choisir **Entrée** puis **Autre localisation**. Dès que le produit a plusieurs emplacements, modifier les quantités depuis Stocks. Le catalogue affiche le total et le détail par site.

Une entrée ajoute des unités, une sortie les soustrait et un ajustement fixe la quantité finale. Le motif est obligatoire. Une opération sur un solde périmé nécessite une actualisation.

Les alertes visuelles portent sur les couples produit et emplacement. Une rupture correspond à zéro unité. Le seuil de stock élevé vaut 20 unités par défaut et se règle dans le navigateur. Utiliser **Actualiser** pour intégrer les opérations effectuées dans une autre session.

L’historique inclut le catalogue, les mouvements manuels et les ventes confirmées. Les mouvements antérieurs à la migration stock affichent l’emplacement actuel et un tiret pour le solde après mouvement.

## Commandes

Depuis le catalogue, **Commander** présélectionne un téléphone. **Commandes** ouvre la liste et l’historique de chaque commande. Les prix sont lus en base à la création. Les administrateurs peuvent choisir un client existant. Les autres comptes ne voient que leurs propres commandes.

Le parcours avec livraison suit EN_ATTENTE → CONFIRMEE → EN_PREPARATION → EN_LIVRAISON → LIVREE. Pour un retrait sur place, confirmer directement le retrait depuis EN_PREPARATION. Une adresse peut être associée dès la création, puis tant que la commande reste en attente, et par un administrateur jusqu’à l’expédition.

Le client peut annuler une commande en attente. Un administrateur peut aussi annuler avant l’expédition ou le retrait. Un paiement enregistré sur la commande ou une vente confirmée empêche l’annulation. La commande passe alors par un traitement financier distinct avant toute correction. La livraison ou le retrait crée la vente et déduit le stock si la commande n’a pas encore de vente associée. À la remise, sélectionner le moyen de paiement uniquement si le solde a effectivement été reçu. Le règlement peut aussi être enregistré dans Finances. Pour une ancienne commande livrée sans vente, ouvrir ses détails puis choisir « Régulariser la vente » après vérification des ventes déjà saisies.

## Ventes et CNI

Dans **Ventes**, un administrateur peut choisir une commande confirmée ou saisir une vente directe. La confirmation enregistre le prix unitaire réel en FCFA, la date, le vendeur et les articles, puis déclenche la sortie de stock. L’encaissement reste distinct. Un nouveau client créé à la caisse n’obtient pas de compte de connexion. Les filtres de l’historique utilisent le fuseau du navigateur.

La saisie du numéro de CNI est facultative et liée à la vente. Ne jamais saisir le numéro dans le nom, le téléphone ou un champ libre. Aucune image du document n’est demandée. La fiche commerciale et l’historique restent accessibles aux administrateurs après la purge du numéro.

La lecture est refusée par défaut. Depuis le dossier backend, un opérateur habilité du serveur peut modifier les droits individuels d’un administrateur après vérification de son identité. Remplacer l’adresse par celle du compte concerné.

```bash
npm run identity -- grant adresse@example.com
npm run identity -- revoke adresse@example.com
```

Chaque modification ferme la session concernée. Après reconnexion, ouvrir **Ventes → Détails**, choisir un motif et saisir son propre mot de passe. Le numéro est masqué après 20 secondes ou au changement d’onglet. Les événements CREATE, READ et DENIED sont consignés dans identity_audits pour les ventes existantes lors des opérations administrateur, sans numéro ni mot de passe.

### Avant l’utilisation de données réelles

- Déterminer la nécessité de la collecte et la durée justifiée. Les 30 jours configurés sur ce poste sont une valeur de développement. Le délai part de la saisie et s’applique aux nouvelles fiches. Sans CNI_RETENTION_DAYS valide ou sans clé, la collecte est désactivée.
- Déployer en HTTPS. Injecter CNI_KEY (32 octets aléatoires encodés en base64) depuis un gestionnaire de secrets distinct de la base. Sur ce poste uniquement, elle réside dans backend/.env. Ne pas partager ce fichier. La remplacer sans migration des données rend les numéros antérieurs illisibles.
- Restreindre séparément les accès au serveur, aux journaux, à PostgreSQL et aux sauvegardes. Configurer la suppression des sauvegardes et désactiver toute capture des corps HTTP par les outils de supervision. L’habilitation applicative ne limite pas un opérateur ayant accès au serveur et à la clé.

## Trocs et reprises

Depuis le catalogue administrateur ou les ventes, ouvrir **Troc → Nouveau troc**. Choisir ou créer le client, décrire le bien repris, indiquer son état et son estimation, puis choisir le produit boutique et son prix réel. Une proposition porte sur une unité de chaque côté. Le serveur calcule le complément en FCFA. Une reprise supérieure au prix de vente est refusée, car elle exigerait un décaissement.

- **En attente** — la proposition ne réserve ni ne déplace le stock. La vente associée reste en brouillon.
- **Refusé** — la vente est annulée sans mouvement ni paiement.
- **Accepté** — après contrôle de l’état, acceptation du bien et confirmation d’encaissement si nécessaire, une transaction PostgreSQL confirme la vente, déstocke le produit boutique, crée un produit non publié et enregistre une entrée à l’emplacement choisi. Le prix initial du bien repris correspond à son estimation. Pour un téléphone, vérifier la marque et le prix de revente dans le catalogue avant publication. Les autres biens apparaissent dans Stocks et Ventes.

La date saisie correspond à la date de vente. Le contrôle et l’encaissement sont horodatés à la validation. Pour une vente de 180 000 FCFA avec une reprise de 100 000 FCFA, le journal financier reçoit 80 000 FCFA. Aucun paiement n’est créé à valeur égale. Le moyen de paiement décrit un encaissement effectué hors de l’application.

## Dépenses et finances

Les administrateurs accèdent à **Finances** depuis le catalogue, les ventes ou le troc. Les dates de période sont inclusives et suivent l’heure de Douala. La vue initiale couvre tout l’historique. Les filtres du tableau ne modifient pas les indicateurs de la période.

- **Dépenses** regroupe les charges réglées par catégorie et date. Ne pas ressaisir un remboursement ou un achat de stock comme charge.
- **Mouvements** reprend les règlements, compléments de troc, dépenses et remboursements. Chaque écriture garde son auteur. Les encaissements et remboursements sont saisis après paiement effectif, à la date du jour. Ils ne lancent pas de transfert bancaire ou Mobile Money.
- **Ventes et coûts** affiche les ventes confirmées et leur reste à payer actuel. Pour chaque vente, saisir une seule fois le coût d’acquisition total de toutes les unités vendues. Une reprise entre en stock à sa valeur estimée. Inclure son coût dans le calcul lorsqu’elle est revendue.

### Calculs de gestion en FCFA

Le chiffre d’affaires net est la somme des prix réels multipliés par les quantités vendues, diminuée des remboursements commerciaux de la période. Une vente de 180 000 avec une reprise de 100 000 produit 180 000 de ventes et 80 000 d’encaissement. Le complément de troc est déjà inclus dans les encaissements.

Le solde d’ouverture est le cumul des mouvements antérieurs à la période, à partir de zéro. Le solde de clôture ajoute les encaissements et soustrait les dépenses et remboursements. Il couvre uniquement les mouvements enregistrés. Les coûts des articles ne constituent pas un mouvement supplémentaire.

Le bénéfice estimé correspond au chiffre d’affaires net moins le coût des biens vendus et les dépenses saisies pour la période. L’estimation reste indisponible tant qu’une vente n’a pas de coût. Elle ne calcule ni taxes ni amortissements automatiquement.

Les remboursements commerciaux sont des réductions définitives du prix, rattachées au règlement initial. Ils ne réouvrent pas le solde dû et ne réintègrent pas le produit en stock. Le remboursement d’une avance de commande sans vente confirmée affecte uniquement la trésorerie.

## Tableau de bord React

Dans `admin`, lancer `npm run build` pour compiler le tableau de bord avec Vite et les pages de gestion existantes. Le backend sert l’ensemble sur la même origine. Après connexion, les administrateurs arrivent sur `/dashboard`. Pour développer avec le rechargement à chaud, exécuter `npm run dev` dans `admin` et ouvrir http://localhost:5173/dashboard. La commande démarre le backend local sur le port 5001 si nécessaire et attend sa disponibilité avant de lancer Vite. Ctrl+C laisse intact un backend déjà actif. Pour utiliser un serveur lancé séparément, définir ADMIN_BACKEND, par exemple `ADMIN_BACKEND=http://127.0.0.1:5000 npm run dev`.

La route protégée `GET /api/dashboard?month=2026-12` utilise le mois de Douala par défaut. Les ventes brutes correspondent aux prix réels multipliés par les quantités confirmées avant remboursements. Les commandes incluent toutes les créations du mois, même annulées. Les dépenses sont classées selon leur date de dépense. Les produits disponibles comptent les références publiées et non supprimées avec un stock positif sur au moins un site. Ce dernier indicateur reste actuel quel que soit le mois sélectionné.

Le tableau de bord affiche le chiffre d’affaires après remboursements commerciaux, le nombre de ventes confirmées et leur montant brut. Le graphique quotidien reprend les montants bruts. Le classement mensuel regroupe les cinq références les plus vendues en unités, tous emplacements confondus. Les ruptures et les stocks élevés sont calculés par emplacement sur le stock actuel, même pour un mois passé. Le seuil de stock élevé reprend la valeur choisie dans Stocks sur le même navigateur et la même origine, avec 20 unités par défaut.

## Synchronisation des opérations

Les commandes en attente ne réservent aucune unité. La confirmation réserve les articles par emplacement. Le catalogue et le nombre de références disponibles excluent les réservations. Le module Stocks continue d’afficher les quantités physiques. Une annulation libère la réservation. Une vente confirmée remplace la réservation par une sortie physique, une seule fois.

Dans **Commandes → Détails**, sélectionner le règlement effectivement reçu avant de cliquer sur **Préparer**, ou attendre la remise. Le choix du client ne constitue pas une preuve de paiement. Les règlements Orange Money sont vérifiés manuellement par la boutique. Le montant reçu avant la remise entre immédiatement dans le journal financier. Le chiffre d’affaires suit la vente et le règlement n’est pas compté deux fois.

Dans **Ventes → Nouvelle vente**, sélectionner le client, éventuellement sa CNI, puis le téléphone et le prix réel. Pour une reprise immédiate, cocher **Reprendre un bien en échange** et renseigner le contrôle, le site et la valeur du bien. La reprise s’applique à une unité de vente directe. Seul le complément reçu est encaissé. Pour examiner la proposition ultérieurement, utiliser le module Troc.

Lancer `npm run test:integration` depuis backend avec les dépendances admin et backend installées, PostgreSQL local et Chrome. Les suites utilisent des bases temporaires distinctes de proconnect et des données fictives. Elles vérifient la commande livrée, le retrait, les paiements, la reprise, la confidentialité de la CNI, les mouvements de stock, les dépenses et les statistiques.

## Tests et assurance qualité

Depuis `backend`, lancer `npm test` pour les tests unitaires Jest ou `npm run test:qa` pour la campagne complète avec Supertest, PostgreSQL et Chrome. Préparer l’export web mobile au préalable. Les prérequis, les limites des contrôles et la recette sur appareil figurent dans [le guide d’assurance qualité](docs/assurance-qualite.md).
