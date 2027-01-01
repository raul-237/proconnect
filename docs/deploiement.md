# Mise en ligne de ProConnect+

Le Dockerfile livre le site web client, le back-office et l’API sur une seule origine. La page de connexion est accessible à la racine, le catalogue sur `/products` et l’administration sur `/dashboard`. L’application Expo séparée peut utiliser cette même API en définissant EXPO_PUBLIC_API_URL avant sa compilation.

## Serveur avec Docker Compose

Faire pointer le domaine vers le serveur et ouvrir les ports 80 et 443. Créer un fichier .env privé à la racine du projet sur le serveur, distinct du fichier backend/.env de développement. Définir DOMAIN sans protocole, POSTGRES_PASSWORD et JWT_SECRET. Utiliser deux valeurs aléatoires distinctes, par exemple deux sorties de `openssl rand -hex 32`, pour éviter tout caractère réservé dans l’URL PostgreSQL. Fournir SMTP_URL et MAIL_FROM pour la récupération de mot de passe. La collecte CNI reste désactivée sans clé et durée configurées.

Lancer `docker compose up -d --build`. Contrôler `docker compose ps` puis `https://DOMAINE/health/db`. Créer un compte et vérifier son titulaire avant d’exécuter `docker compose exec boutique node admin-role.js adresse@example.org`. Se reconnecter pour vérifier la redirection.

## Hébergement géré

Utiliser le Dockerfile à la racine, fournir une base PostgreSQL via DATABASE_URL et définir JWT_SECRET et APP_URL. Monter un volume persistant accessible en écriture par l’utilisateur node sur `/app/backend/.local/products`. Le fournisseur doit terminer HTTPS et transmettre au port PORT. Utiliser `/health/db` comme sonde.

## Données

Par défaut le déploiement démarre avec une base vide. La migration du catalogue, des comptes, de l’historique et des médias est une opération distincte. Prévoir une sauvegarde de PostgreSQL, du volume des produits et des clés CNI dans des emplacements séparés et tester la restauration. Ne pas envoyer les fichiers .env ou backend/.local dans le dépôt.
