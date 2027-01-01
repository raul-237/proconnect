# ProConnect+ Sales

Application client Expo Router pour Android et iOS. Les photos et les caractéristiques viennent du catalogue publié. L’image de présentation locale est illustrative. Aucun identifiant de démonstration ni produit fictif n’est inclus dans l’application.

## Développement

1. Installer les dépendances du backend et de l’interface d’administration comme décrit dans le README racine. Dans backend, appliquer les migrations, générer Prisma puis démarrer avec `PORT=5001 npm start`.
2. Dans mobile, exécuter `npx @expo/agent-cli install` pour restaurer le projet.
3. Pour Android, lancer `npx @expo/agent-cli dev --android`. Sur macOS avec Xcode, utiliser `npx @expo/agent-cli dev --ios`. L’aperçu navigateur utilise `npx @expo/agent-cli dev --web` sur http://localhost:8081.
4. L’émulateur Android utilise http://10.0.2.2:5001. Le simulateur iOS et le navigateur utilisent http://localhost:5001. Sur un téléphone physique, définir EXPO_PUBLIC_API_URL dans mobile/.env.local avec l’URL HTTPS accessible au téléphone, puis relancer Expo. Ne pas mettre de secrets dans cette variable publique.

Le serveur reste limité à la boucle locale en développement. Ne pas exposer l’administration ni la base de données directement sur Internet. Pour tester sur réseau privé, le backend accepte un paramètre HOST explicite. Les connexions HTTP locales peuvent être bloquées par la configuration réseau de l’appareil.

## Parcours

Le client consulte les annonces publiées sans compte. Il peut choisir le site de retrait de chaque article, ajouter plusieurs modèles et ajuster les quantités. Le panier est conservé en mémoire pendant la session. Il peut être préparé avant la connexion. Chaque commande est rattachée au compte connecté.

La livraison requiert une adresse. Le moyen de paiement est une préférence affichée dans la commande de la boutique. Aucun argent n’est débité et aucun règlement n’est créé par le téléphone. Une commande en attente peut être annulée. Les achats affichent les ventes confirmées liées à la fiche client du compte. Le bouton WhatsApp ouvre une conversation et ne transmet aucun message automatiquement.

## Vérifications

- `npx @expo/agent-cli typecheck` et `npx @expo/agent-cli lint`
- `npx @expo/agent-cli export --platform all` produit les bundles JS et les ressources dans dist.
- Le scénario backend/tests/mobile.cjs utilise Playwright, Chrome, le bundle web et une base de test vide migrée. Il exige un nom de base pc_test_ suivi de chiffres.

Pour consulter le dernier export web sans Metro, exécuter `npm run preview` dans mobile puis ouvrir http://localhost:8081. Utiliser un seul serveur sur le port 8081 à la fois.

## Navigation et API

Les cinq onglets donnent accès à Accueil, Catalogue, Commandes, Favoris et Profil. Depuis une fiche produit, le client connecté peut ajouter ou retirer un favori. Les favoris sont enregistrés par compte dans PostgreSQL. Commandes ouvre le panier ou le catalogue si le panier est vide et donne accès à l’historique. Profil présente le nom et l’adresse e-mail en lecture seule. Le changement de mot de passe ferme la session.

Le service `src/services/api.ts` ajoute le chemin `/api` si nécessaire et charge les annonces publiques via `GET /api/shop`. Sur téléphone, utiliser une adresse accessible sur le réseau et jamais localhost. Par exemple, pour un ordinateur d’adresse privée 192.168.1.20, lancer le backend avec `HOST=192.168.1.20 PORT=5001 npm start` et définir `EXPO_PUBLIC_API_URL=http://192.168.1.20:5001/api` pour des tests avec des données fictives sur un réseau de confiance. En production, définir une URL HTTPS avant la compilation.
