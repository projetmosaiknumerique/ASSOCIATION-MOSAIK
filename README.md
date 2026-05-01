## SENEB Gestion Stock Mosaik (WAMP + Docker)

Application web HTML/CSS/JS + API PHP : authentification admin, dashboard, CRUD (produits, clients, fournisseurs, commandes), recherche, assistant conversationnel, export PDF et import CSV.

### Base de données
1. Importer `seneb.sql` dans MySQL (base `seneb`).
2. Vérifier `backend/config.php` (hôte, port, identifiants MySQL).
3. Créer le premier compte administrateur :
   ```bash
   php backend/scripts/seed_admin.php
   ```
   Modifiez le script ou la base si vous souhaitez d’autres identifiants que ceux définis dans le script.

### Dépendances PHP (PDF)
Dans le dossier `backend/` :
```bash
composer install
```

### Configuration DB (WAMP et Docker)
`backend/config.php` lit maintenant d'abord les variables d'environnement, puis bascule sur des valeurs par défaut WAMP :
- `DB_HOST` (defaut: `127.0.0.1`)
- `DB_PORT` (defaut: `3306`)
- `DB_NAME` (defaut: `seneb`)
- `DB_USER` (defaut: `root`)
- `DB_PASS` (defaut: vide)
- `DB_CHARSET` (defaut: `utf8mb4`)

### Documentation ports (optionnel)
- Fichier de référence : `docs/PORTS-CONTRAT-API.md`

### Lancement WAMP
URL typique : `http://localhost/SENEB-GestionStockMosaik/`

### Option serveur PHP intégré
```bash
php -S localhost:8000 -t backend/public
```

### Lancement Docker (sans conflit WAMP)
Cette configuration Docker est prévue pour cohabiter avec WAMP sans conflit :
- App web: `http://localhost:8090/`
- Base Docker (MariaDB): `127.0.0.1:3310`

Depuis la racine du projet :
```bash
docker compose up -d --build
```

Arrêt des conteneurs :
```bash
docker compose down
```

Réinitialiser la base Docker (supprime les donnees du volume) :
```bash
docker compose down -v
docker compose up -d --build
```

Notes Docker :
- Le schema initial est charge automatiquement depuis `seneb.sql` au premier demarrage de `seneb-db`.
- Les identifiants DB utilises par défaut en Docker sont definis dans `docker-compose.yml`.
- Si tu veux des secrets differents, modifie les variables d'environnement dans `docker-compose.yml` (ou passe par un fichier `.env`).
- Image base en conteneur: `mariadb:11` (compatible MySQL pour ce projet).

### Exemples CSV (tests d’import)
Fichiers dans `backend/public/samples/` : `exemple-import-produits.csv`, `exemple-import-clients.csv`, `exemple-import-fournisseurs.csv`. Depuis l’admin, **Importer un CSV** → liens d’exemple dans la boîte de dialogue. Les références `TEST-CSV-*` peuvent être réimportées (mise à jour).

### Vérification rapide
- Connexion avec le compte créé par `seed_admin.php`.
- Assistant : questions du type « stock faible », « résumé dashboard », « aide ».
- Bouton **Actualiser** pour synchroniser les données.
