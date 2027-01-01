# Base de données PROCONNECT

```mermaid
erDiagram
  users |o--o| customers : user
  customers ||--o{ identity_records : customer
  categories ||--o{ products : category
  users ||--o{ products : editor
  products ||--o{ product_images : product
  products ||--o{ stocks : product
  stocks ||--o{ stock_movements : stock
  users ||--o{ stock_movements : actor
  sales |o--o{ stock_movements : sale
  users ||--o{ orders : user
  customers ||--o{ orders : customer
  orders ||--o{ order_events : order
  users |o--o{ order_events : actor
  orders ||--o{ order_items : order
  stocks ||--o{ order_items : stock
  sales |o--o| identity_records : sale
  users ||--o{ identity_audits : actor
  sales ||--o{ identity_audits : sale
  users ||--o{ sales : seller
  customers ||--o{ sales : customer
  orders |o--o| sales : order
  sales ||--o{ sale_items : sale
  stocks ||--o{ sale_items : stock
  sales |o--o{ payments : sale
  orders |o--o{ payments : order
  users ||--o{ payments : actor
  orders ||--o{ deliveries : order
  sales ||--o{ barter_transactions : sale
  users |o--o{ barter_transactions : reviewer
  products |o--o| barter_transactions : received_product
  users ||--o{ expenses : actor
  payments |o--o| financial_transactions : payment
  expenses |o--o| financial_transactions : expense
  users ||--o{ financial_transactions : actor
  users ||--o{ notifications : user
```

## Initialisation

Depuis `backend/`, exécuter `npm ci`, définir `DATABASE_URL` pour la base PostgreSQL cible puis exécuter `npx prisma migrate deploy`. La migration SQL contient des contraintes et déclencheurs absents du modèle Prisma. Éviter `db push`, qui les omettrait. Sur une base de test vide après migration, lancer `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/test.sql`.

## Décisions de conception à confirmer

- Une seule devise pour le magasin. Les prix unitaires sont conservés sur chaque ligne. Une ligne identifie son produit via le stock et son emplacement. Garder cette association stable.
- Les commandes commencent en EN_ATTENTE. À la confirmation, l’API déduit du disponible les engagements des commandes confirmées, en préparation, en livraison ou livrées sans vente confirmée. Le stock physique reste inchangé jusqu’au passage de la vente de DRAFT à CONFIRMED. Les mouvements manuels restent indépendants des engagements. Les changements de statut effectués dans l’application sont consignés dans order_events.
- Plusieurs paiements peuvent viser une même vente ou commande. Chaque règlement a une référence unique. Paiements et dépenses alimentent automatiquement le journal financier. Le troc décrit les deux lots et leurs valeurs estimées. Les biens sortants doivent aussi figurer dans les lignes de vente.
- L’API devra contrôler le solde cumulé (acomptes de commande inclus), et la valorisation du troc. Définir les procédures de remboursement et de correction avant exploitation. Pour les mouvements manuels, enregistrer le mouvement et mettre à jour la quantité ensemble.

## Accès à mettre en œuvre avant production

- Authentifier l’utilisateur et vérifier son rôle ADMIN actif pour créer, publier, modifier ou supprimer une annonce et ses médias. Déduire les identifiants des acteurs de la session. Le champ editor_id seul ne garantit aucune autorisation. Interdire au rôle applicatif les écritures directes dans le journal financier et les suppressions de documents confirmés, en adaptant les droits des déclencheurs.
- Chaque numéro enregistré depuis Ventes est chiffré par le serveur avec AES-256-GCM. Les identifiants du client et de la vente et l’échéance sont authentifiés avec le contenu. La clé reste hors de la base. L’historique conserve des libellés et localisations figés au moment de la vente.
- L’accès au numéro exige un administrateur actif avec can_read_identity, une session valide, son mot de passe et un motif. La lecture est bloquée dès expires_at. Le serveur purge les fiches de vente expirées au démarrage puis chaque heure. Les éventuelles fiches historiques sans vente doivent être traitées séparément. Voir le README pour l’exploitation.
