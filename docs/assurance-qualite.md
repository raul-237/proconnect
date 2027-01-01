# Assurance qualité ProConnect+

## Commandes

Depuis `backend`, exécuter `npm test` après une modification métier. Jest teste les prix, les reprises, la trésorerie, la saisie des produits, les fichiers, les réservations, les sessions et la durée du blocage des tentatives. Ces tests ne nécessitent pas PostgreSQL.

Pour les parcours complets, installer les dépendances des trois projets, disposer de Chrome et de PostgreSQL local sous Linux, et actualiser l’export web Expo depuis `mobile` avec `npx @expo/agent-cli export --platform web`. Utiliser la configuration de développement par défaut pour l’export. Depuis `backend`, exécuter `npm run test:qa`. Le script reconstruit l’administration et utilise une base temporaire par suite, une clé CNI éphémère et des identités fictives.

## Critères de contrôle

- Jest et Supertest vérifient les statuts 401 et 403, la relation utilisateur-client, les caractères spéciaux traités comme données, le stockage du mot de passe et la déconnexion. Les contrôles SQL sont des tests de régression sur les entrées et les requêtes paramétrées.
- Une sauvegarde PostgreSQL au format personnalisé est restaurée dans une seconde base. Une jointure vérifie que la fiche client correspond au compte. Les fichiers de produits, les clés de déchiffrement et la restauration d’une sauvegarde de production restent hors de ce test.
- Playwright vérifie l’inscription, la connexion, les produits et leur publication, les mouvements de stock, les commandes, les ventes, le troc et les dépenses. Les statistiques sont comparées aux montants attendus. Les opérations concurrentes ne doivent pas produire de double débit.
- Le parcours mobile web simule la perte du réseau pendant le contrôle du stock, puis le retour du réseau. Le test vérifie qu’aucune commande n’existe avant confirmation, que le choix Orange Money ne déclenche pas de débit et que le client voit le règlement enregistré par l’administrateur après rechargement. Aucun transfert opérateur ni notification push ne sont simulés comme un paiement réel.

## Recette sur appareil

Pour chaque appareil, consigner le modèle, la version du système, la version de l’application, le réseau et le résultat. Configurer EXPO_PUBLIC_API_URL sur un serveur de test accessible au téléphone. Utiliser un compte de test sans données personnelles.

| Plateforme | Contrôle à réaliser |
| --- | --- |
| Android physique | Installation, lancement à froid, bouton retour, reprise après mise en veille, bascule Wi-Fi et données mobiles |
| Émulateur Android | Petits écrans, clavier, catalogue, commandes et historique après reconnexion |
| iPhone physique | Zones de sécurité, navigation par gestes, clavier, session et reprise après perte du réseau |
| Simulateur iOS | Tailles d’écran, rotation si activée, changement d’échelle du texte, restauration de la session |

Mesurer trois lancements à froid et le délai de chargement du catalogue. Vérifier le défilement, les libellés, la lisibilité des prix et le retour aux écrans précédents. Couper la connexion avant la soumission puis pendant la réponse du serveur. Après reconnexion, consulter l’historique avant de relancer une commande et vérifier le nombre de ventes et de paiements. Une mesure dans Chrome ne caractérise pas les performances natives.

## Résultat du 31 décembre 2026

La commande `npm run test:qa` a terminé avec le code 0. Les 16 tests unitaires Jest, les 11 contrôles HTTP Jest et Supertest et les 4 tests du service API mobile sont passés. Les parcours Chrome couvrent les onze opérations fonctionnelles prévues, la redirection par rôle, les autorisations CNI, la rupture avant validation, la coupure réseau et le paiement reçu après actualisation. La restauration PostgreSQL a réussi. Le contrôle final a trouvé zéro base temporaire restante.

L’écran de bienvenue est apparu en 2 308 ms lors de la dernière exécution Chrome en vue 390 × 844. Cette observation inclut le lancement de la page et son animation. Le message ERR_INTERNET_DISCONNECTED correspond à la coupure volontaire. Aucun appareil physique ni émulateur natif n’a été testé. Les notifications externes de paiement restent à vérifier lors du raccordement à l’opérateur.
