<?php
declare(strict_types=1);

use Seneb\Database;

require_once __DIR__ . '/../src/Database.php';
$config = require __DIR__ . '/../config.php';
$pdo = Database::connection($config);
session_start();

function jsonBody(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function ensureAuth(): void
{
    if (!isset($_SESSION['admin_id'])) {
        http_response_code(401);
        echo json_encode(['message' => 'Acces refuse.']);
        exit;
    }
}

function routeIs(string $path, string $route): bool
{
    return preg_match('#' . preg_quote($route, '#') . '$#', $path) === 1;
}

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/';
$isApiRequest = preg_match('#/api(?:/|$)#', $path) === 1;

$decodedPath = urldecode($path);
if (preg_match('#/LOGO SENEB\.jpeg$#', $decodedPath) === 1) {
    $logoFile = dirname(__DIR__, 2) . '/LOGO SENEB.jpeg';
    if (is_file($logoFile)) {
        header('Content-Type: image/jpeg');
        readfile($logoFile);
        exit;
    }
}

if (!$isApiRequest) {
    $indexFile = __DIR__ . '/index.html';
    if (is_file($indexFile)) {
        header('Content-Type: text/html; charset=UTF-8');
        readfile($indexFile);
        exit;
    }
}

header('Content-Type: application/json');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (routeIs($path, '/api/login') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = jsonBody();
    $stmt = $pdo->prepare('SELECT id, username, password_hash FROM admin WHERE username = :u LIMIT 1');
    $stmt->execute(['u' => trim((string)($body['username'] ?? ''))]);
    $admin = $stmt->fetch();
    if (!$admin || !password_verify((string)($body['password'] ?? ''), $admin['password_hash'])) {
        http_response_code(401);
        echo json_encode(['message' => 'Identifiants invalides.']);
        exit;
    }
    $_SESSION['admin_id'] = (int)$admin['id'];
    $_SESSION['admin_username'] = $admin['username'];
    echo json_encode(['message' => 'Connexion reussie.', 'username' => $admin['username']]);
    exit;
}

if (routeIs($path, '/api/logout') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    session_destroy();
    echo json_encode(['message' => 'Deconnexion ok.']);
    exit;
}

if (routeIs($path, '/api/session') && $_SERVER['REQUEST_METHOD'] === 'GET') {
    if (!isset($_SESSION['admin_id'])) {
        http_response_code(401);
        echo json_encode(['authenticated' => false]);
        exit;
    }
    echo json_encode(['authenticated' => true, 'username' => $_SESSION['admin_username'] ?? 'admin']);
    exit;
}

if (routeIs($path, '/api/dashboard') && $_SERVER['REQUEST_METHOD'] === 'GET') {
    ensureAuth();
    $stats = [
        'produits' => (int)$pdo->query('SELECT COUNT(*) FROM produit')->fetchColumn(),
        'faibleStock' => (int)$pdo->query('SELECT COUNT(*) FROM alerte_stock')->fetchColumn(),
        'mouvements' => (int)$pdo->query('SELECT COUNT(*) FROM mouvement_stock')->fetchColumn(),
        'clients' => (int)$pdo->query('SELECT COUNT(*) FROM client')->fetchColumn(),
        'fournisseurs' => (int)$pdo->query('SELECT COUNT(*) FROM fournisseur')->fetchColumn(),
        'commandes' => (int)$pdo->query('SELECT COUNT(*) FROM commande')->fetchColumn(),
    ];
    $mouvements = $pdo->query(
        "SELECT DATE(date_mouvement) AS jour,
                SUM(CASE WHEN type='entree' THEN quantite ELSE 0 END) AS entrees,
                SUM(CASE WHEN type='sortie' THEN quantite ELSE 0 END) AS sorties
         FROM mouvement_stock
         GROUP BY DATE(date_mouvement)
         ORDER BY jour DESC
         LIMIT 14"
    )->fetchAll();
    echo json_encode(['stats' => $stats, 'mouvements' => array_reverse($mouvements)]);
    exit;
}

if (routeIs($path, '/api/produits') && $_SERVER['REQUEST_METHOD'] === 'GET') {
    ensureAuth();
    $rows = $pdo->query(
        "SELECT p.id_produits, p.nom, p.reference, p.quantite, p.seuil_alert, p.prix_vente, p.etat_recyclage,
            CASE
                WHEN p.quantite <= p.seuil_alert THEN 'rupture'
                WHEN p.quantite <= (p.seuil_alert + 5) THEN 'faible'
                ELSE 'disponible'
            END AS statut,
            (SELECT GROUP_CONCAT(DISTINCT c2.nom ORDER BY c2.nom SEPARATOR ', ')
             FROM appartient a2 INNER JOIN categorie c2 ON c2.ID_categorie = a2.ID_categorie
             WHERE a2.id_produits = p.id_produits) AS categories_noms,
            (CASE WHEN p.etat_recyclage = 'reutilisable' THEN 'Revente normale' ELSE 'Recyclage' END) AS circuit_vente,
            (CASE
                WHEN p.etat_recyclage = 'reutilisable' THEN NULL
                WHEN EXISTS (
                    SELECT 1 FROM appartient ax
                    INNER JOIN categorie cx ON cx.ID_categorie = ax.ID_categorie
                    WHERE ax.id_produits = p.id_produits
                      AND (LOWER(cx.nom) LIKE '%écolog%' OR LOWER(cx.nom) LIKE '%ecolog%')
                ) THEN 'Voldalia'
                WHEN EXISTS (
                    SELECT 1 FROM appartient ay
                    INNER JOIN categorie cy ON cy.ID_categorie = ay.ID_categorie
                    WHERE ay.id_produits = p.id_produits
                      AND (LOWER(cy.nom) LIKE '%maison%' OR LOWER(cy.nom) LIKE '%mobilier%')
                ) THEN 'Ecomaison'
                ELSE 'Voldelia'
            END) AS entreprise_recyclage
         FROM produit p
         ORDER BY p.id_produits DESC"
    )->fetchAll();
    echo json_encode($rows);
    exit;
}
if (routeIs($path, '/api/produits') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    ensureAuth();
    $b = jsonBody();
    $er = trim((string)($b['etat_recyclage'] ?? 'reutilisable'));
    if (!in_array($er, ['reutilisable', 'a_recycler'], true)) {
        $er = 'reutilisable';
    }
    $stmt = $pdo->prepare(
        'INSERT INTO produit (nom, reference, quantite, seuil_alert, prix_vente, etat_recyclage) VALUES (:nom,:ref,:q,:s,:p,:er)'
    );
    $stmt->execute([
        'nom' => trim((string)($b['nom'] ?? '')),
        'ref' => trim((string)($b['reference'] ?? '')),
        'q' => (int)($b['quantite'] ?? 0),
        's' => (int)($b['seuil_alert'] ?? 5),
        'p' => (float)($b['prix_vente'] ?? 0),
        'er' => $er,
    ]);
    echo json_encode(['message' => 'Produit ajoute.']);
    exit;
}
if (preg_match('#/api/produits/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'PUT') {
    ensureAuth();
    $b = jsonBody();
    $er = trim((string)($b['etat_recyclage'] ?? 'reutilisable'));
    if (!in_array($er, ['reutilisable', 'a_recycler'], true)) {
        $er = 'reutilisable';
    }
    $stmt = $pdo->prepare(
        'UPDATE produit SET nom=:nom, reference=:ref, quantite=:q, seuil_alert=:s, prix_vente=:p, etat_recyclage=:er WHERE id_produits=:id'
    );
    $stmt->execute([
        'id' => (int)$m[1],
        'nom' => trim((string)($b['nom'] ?? '')),
        'ref' => trim((string)($b['reference'] ?? '')),
        'q' => (int)($b['quantite'] ?? 0),
        's' => (int)($b['seuil_alert'] ?? 5),
        'p' => (float)($b['prix_vente'] ?? 0),
        'er' => $er,
    ]);
    echo json_encode(['message' => 'Produit modifie.']);
    exit;
}
if (preg_match('#/api/produits/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'DELETE') {
    ensureAuth();
    $stmt = $pdo->prepare('DELETE FROM produit WHERE id_produits=:id');
    $stmt->execute(['id' => (int)$m[1]]);
    echo json_encode(['message' => 'Produit supprime.']);
    exit;
}

if (routeIs($path, '/api/clients') && $_SERVER['REQUEST_METHOD'] === 'GET') {
    ensureAuth();
    $rows = $pdo->query('SELECT ID_client, nom, prenom, email, telephone, entreprise, ville, statut FROM client ORDER BY ID_client DESC')->fetchAll();
    echo json_encode($rows);
    exit;
}
if (routeIs($path, '/api/clients') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    ensureAuth();
    $b = jsonBody();
    $stmt = $pdo->prepare(
        'INSERT INTO client (nom, prenom, email, telephone, entreprise, ville, statut) VALUES (:nom,:pre,:email,:tel,:ent,:ville,:statut)'
    );
    $stmt->execute([
        'nom' => trim((string)($b['nom'] ?? '')),
        'pre' => trim((string)($b['prenom'] ?? '')),
        'email' => trim((string)($b['email'] ?? '')),
        'tel' => trim((string)($b['telephone'] ?? '')),
        'ent' => trim((string)($b['entreprise'] ?? '')),
        'ville' => trim((string)($b['ville'] ?? '')),
        'statut' => trim((string)($b['statut'] ?? 'actif')),
    ]);
    echo json_encode(['message' => 'Client ajoute.']);
    exit;
}
if (preg_match('#/api/clients/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'PUT') {
    ensureAuth();
    $b = jsonBody();
    $stmt = $pdo->prepare(
        'UPDATE client SET nom=:nom, prenom=:pre, email=:email, telephone=:tel, entreprise=:ent, ville=:ville, statut=:statut WHERE ID_client=:id'
    );
    $stmt->execute([
        'id' => (int)$m[1],
        'nom' => trim((string)($b['nom'] ?? '')),
        'pre' => trim((string)($b['prenom'] ?? '')),
        'email' => trim((string)($b['email'] ?? '')),
        'tel' => trim((string)($b['telephone'] ?? '')),
        'ent' => trim((string)($b['entreprise'] ?? '')),
        'ville' => trim((string)($b['ville'] ?? '')),
        'statut' => trim((string)($b['statut'] ?? 'actif')),
    ]);
    echo json_encode(['message' => 'Client modifie.']);
    exit;
}
if (preg_match('#/api/clients/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'DELETE') {
    ensureAuth();
    $id = (int)$m[1];
    $pdo->beginTransaction();
    try {
        $delCmd = $pdo->prepare('DELETE FROM commande WHERE ID_client = :id');
        $delCmd->execute(['id' => $id]);
        $nbCmd = $delCmd->rowCount();
        $pdo->prepare('DELETE FROM client WHERE ID_client = :id')->execute(['id' => $id]);
        $pdo->commit();
        echo json_encode(['message' => 'Client supprime.', 'commandes_supprimees' => $nbCmd]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        http_response_code(400);
        echo json_encode(['message' => 'Suppression client impossible: ' . $e->getMessage()]);
    }
    exit;
}

if (routeIs($path, '/api/fournisseurs') && $_SERVER['REQUEST_METHOD'] === 'GET') {
    ensureAuth();
    $rows = $pdo->query(
        'SELECT id_fournisseur, nom_entreprise, contact_nom, contact_prenom, email, ville, pays, statut FROM fournisseur ORDER BY id_fournisseur DESC'
    )->fetchAll();
    echo json_encode($rows);
    exit;
}
if (routeIs($path, '/api/fournisseurs') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    ensureAuth();
    $b = jsonBody();
    $stmt = $pdo->prepare(
        'INSERT INTO fournisseur (nom_entreprise, contact_nom, contact_prenom, email, ville, pays, statut) VALUES (:nom,:cn,:cp,:email,:ville,:pays,:statut)'
    );
    $stmt->execute([
        'nom' => trim((string)($b['nom_entreprise'] ?? '')),
        'cn' => trim((string)($b['contact_nom'] ?? '')),
        'cp' => trim((string)($b['contact_prenom'] ?? '')),
        'email' => trim((string)($b['email'] ?? '')),
        'ville' => trim((string)($b['ville'] ?? '')),
        'pays' => trim((string)($b['pays'] ?? '')),
        'statut' => trim((string)($b['statut'] ?? 'actif')),
    ]);
    echo json_encode(['message' => 'Fournisseur ajoute.']);
    exit;
}
if (preg_match('#/api/fournisseurs/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'PUT') {
    ensureAuth();
    $b = jsonBody();
    $stmt = $pdo->prepare(
        'UPDATE fournisseur SET nom_entreprise=:nom, contact_nom=:cn, contact_prenom=:cp, email=:email, ville=:ville, pays=:pays, statut=:statut WHERE id_fournisseur=:id'
    );
    $stmt->execute([
        'id' => (int)$m[1],
        'nom' => trim((string)($b['nom_entreprise'] ?? '')),
        'cn' => trim((string)($b['contact_nom'] ?? '')),
        'cp' => trim((string)($b['contact_prenom'] ?? '')),
        'email' => trim((string)($b['email'] ?? '')),
        'ville' => trim((string)($b['ville'] ?? '')),
        'pays' => trim((string)($b['pays'] ?? '')),
        'statut' => trim((string)($b['statut'] ?? 'actif')),
    ]);
    echo json_encode(['message' => 'Fournisseur modifie.']);
    exit;
}
if (preg_match('#/api/fournisseurs/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'DELETE') {
    ensureAuth();
    try {
        $stmt = $pdo->prepare('DELETE FROM fournisseur WHERE id_fournisseur=:id');
        $stmt->execute(['id' => (int)$m[1]]);
        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['message' => 'Fournisseur introuvable.']);
            exit;
        }
        echo json_encode(['message' => 'Fournisseur supprime.']);
    } catch (Throwable $e) {
        http_response_code(400);
        echo json_encode(['message' => 'Suppression fournisseur impossible: ' . $e->getMessage()]);
    }
    exit;
}

if (routeIs($path, '/api/commandes') && $_SERVER['REQUEST_METHOD'] === 'GET') {
    ensureAuth();
    $rows = $pdo->query(
        "SELECT c.ID_commande, c.description, c.date_cmd, c.ID_client,
                CONCAT(COALESCE(cl.nom,''), ' ', COALESCE(cl.prenom,'')) AS client_nom
         FROM commande c
         INNER JOIN client cl ON cl.ID_client = c.ID_client
         ORDER BY c.ID_commande DESC"
    )->fetchAll();
    echo json_encode($rows);
    exit;
}
if (routeIs($path, '/api/commandes') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    ensureAuth();
    $b = jsonBody();
    $stmt = $pdo->prepare('INSERT INTO commande (description, ID_client) VALUES (:d,:c)');
    $stmt->execute([
        'd' => trim((string)($b['description'] ?? '')),
        'c' => (int)($b['ID_client'] ?? 0),
    ]);
    echo json_encode(['message' => 'Commande ajoutee.']);
    exit;
}
if (preg_match('#/api/commandes/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'PUT') {
    ensureAuth();
    $b = jsonBody();
    $stmt = $pdo->prepare('UPDATE commande SET description=:d, ID_client=:c WHERE ID_commande=:id');
    $stmt->execute([
        'id' => (int)$m[1],
        'd' => trim((string)($b['description'] ?? '')),
        'c' => (int)($b['ID_client'] ?? 0),
    ]);
    echo json_encode(['message' => 'Commande modifiee.']);
    exit;
}
if (preg_match('#/api/commandes/(\d+)$#', $path, $m) === 1 && $_SERVER['REQUEST_METHOD'] === 'DELETE') {
    ensureAuth();
    try {
        $stmt = $pdo->prepare('DELETE FROM commande WHERE ID_commande=:id');
        $stmt->execute(['id' => (int)$m[1]]);
        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['message' => 'Commande introuvable.']);
            exit;
        }
        echo json_encode(['message' => 'Commande supprimee.']);
    } catch (Throwable $e) {
        http_response_code(400);
        echo json_encode(['message' => 'Suppression commande impossible: ' . $e->getMessage()]);
    }
    exit;
}

if (routeIs($path, '/api/insights') && $_SERVER['REQUEST_METHOD'] === 'GET') {
    ensureAuth();
    $lowRows = $pdo->query(
        "SELECT nom, quantite, seuil_alert
         FROM produit
         WHERE quantite <= seuil_alert
         ORDER BY quantite ASC
         LIMIT 5"
    )->fetchAll();
    $topSorties = $pdo->query(
        "SELECT p.nom, SUM(m.quantite) AS total_sorties
         FROM mouvement_stock m
         INNER JOIN produit p ON p.id_produits = m.id_produits
         WHERE m.type = 'sortie'
         GROUP BY p.id_produits, p.nom
         ORDER BY total_sorties DESC
         LIMIT 5"
    )->fetchAll();
    echo json_encode(['alertesPrioritaires' => $lowRows, 'topSorties' => $topSorties]);
    exit;
}

if (routeIs($path, '/api/chatbot') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    ensureAuth();
    $body = jsonBody();
    $message = mb_strtolower(trim((string)($body['message'] ?? '')));
    $lowStockCount = (int)$pdo->query('SELECT COUNT(*) FROM alerte_stock')->fetchColumn();
    $totalProducts = (int)$pdo->query('SELECT COUNT(*) FROM produit')->fetchColumn();
    $totalClients = (int)$pdo->query('SELECT COUNT(*) FROM client')->fetchColumn();
    $totalCommandes = (int)$pdo->query('SELECT COUNT(*) FROM commande')->fetchColumn();

    if (str_contains($message, 'stock') || str_contains($message, 'rupture') || str_contains($message, 'alerte')) {
        echo json_encode(['reply' => "⚠️ Actuellement {$lowStockCount} produit(s) sous le seuil d'alerte. Envisagez un réapprovisionnement par priorité."]);
        exit;
    }
    if (str_contains($message, 'resume') || str_contains($message, 'dashboard')) {
        echo json_encode(['reply' => "📊 Synthèse : {$totalProducts} produit(s), {$totalClients} client(s), {$totalCommandes} commande(s)."]);
        exit;
    }
    if (str_contains($message, 'meilleures ventes') || str_contains($message, 'top sortie')) {
        $top = $pdo->query(
            "SELECT p.nom, SUM(m.quantite) AS total_sorties
             FROM mouvement_stock m
             INNER JOIN produit p ON p.id_produits = m.id_produits
             WHERE m.type = 'sortie'
             GROUP BY p.id_produits, p.nom
             ORDER BY total_sorties DESC
             LIMIT 3"
        )->fetchAll();
        if (!$top) {
            echo json_encode(['reply' => '📭 Aucune donnée de sortie enregistrée pour l’instant. Saisissez des mouvements de type « sortie » pour obtenir un classement.']);
            exit;
        }
        $parts = array_map(static fn(array $row): string => ($row['nom'] ?? 'Produit') . ' (' . (int)($row['total_sorties'] ?? 0) . ')', $top);
        echo json_encode(['reply' => '🏆 Meilleures sorties : ' . implode(', ', $parts) . '.']);
        exit;
    }
    if (str_contains($message, 'client')) {
        echo json_encode(['reply' => "👥 {$totalClients} client(s) en base. Gestion depuis l’onglet Clients (création, modification, suppression, recherche)."]);
        exit;
    }
    if (str_contains($message, 'fournisseur')) {
        $totalFournisseurs = (int)$pdo->query('SELECT COUNT(*) FROM fournisseur')->fetchColumn();
        echo json_encode(['reply' => "🏭 {$totalFournisseurs} fournisseur(s). Vérifiez coordonnées et statut avant validation."]);
        exit;
    }
    if (str_contains($message, 'produit')) {
        echo json_encode(['reply' => "📦 {$totalProducts} référence(s) produit. Quantités, seuils et prix sont éditables dans l’onglet Produits."]);
        exit;
    }
    if (str_contains($message, 'commande')) {
        echo json_encode(['reply' => '🛒 Les commandes se gèrent dans l’onglet Commandes (création, modification, suppression).']);
        exit;
    }
    if (str_contains($message, 'bonjour') || str_contains($message, 'salut') || str_contains($message, 'hello')) {
        echo json_encode(['reply' => '👋 Bonjour ! Je peux répondre sur le stock, le tableau de bord, les ventes, les clients, les fournisseurs et les commandes.']);
        exit;
    }
    if (str_contains($message, 'aide') || str_contains($message, 'help')) {
        echo json_encode(['reply' => '💡 Exemples : « stock faible », « résumé dashboard », « meilleures ventes », « clients », « fournisseurs », « commandes ».']);
        exit;
    }
    echo json_encode(['reply' => '🤔 Je couvre : alertes stock, résumé d’activité, tops sorties, commandes, clients et fournisseurs. Reformulez votre question ou tapez « aide ».']);
    exit;
}

if (routeIs($path, '/api/import/csv') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    ensureAuth();
    if (!isset($_FILES['file']) || !is_array($_FILES['file']) || (int)($_FILES['file']['error'] ?? 0) !== UPLOAD_ERR_OK) {
        http_response_code(400);
        echo json_encode(['message' => 'Fichier CSV manquant ou invalide.']);
        exit;
    }
    $entity = strtolower(trim((string)($_POST['entity'] ?? '')));
    if (!in_array($entity, ['produits', 'clients', 'fournisseurs'], true)) {
        http_response_code(400);
        echo json_encode(['message' => 'Type inconnu. Utilisez : produits, clients ou fournisseurs.']);
        exit;
    }
    $tmp = (string) $_FILES['file']['tmp_name'];
    $fh = fopen($tmp, 'rb');
    if ($fh === false) {
        http_response_code(500);
        echo json_encode(['message' => 'Lecture du fichier impossible.']);
        exit;
    }
    $peek = fread($fh, 3);
    if ($peek !== "\xEF\xBB\xBF") {
        rewind($fh);
    }
    $headerRow = fgetcsv($fh, 0, ',', '"');
    if ($headerRow === false || $headerRow === [null] || $headerRow === []) {
        fclose($fh);
        http_response_code(400);
        echo json_encode(['message' => 'CSV vide ou sans en-tête.']);
        exit;
    }
    $normalize = static function (string $h): string {
        $h = strtolower(trim($h));
        $h = str_replace([' ', '-'], '_', $h);
        $h = preg_replace('/[^a-z0-9_]/', '', $h) ?? '';
        if ($h === 'ref' || $h === 'sku') {
            return 'reference';
        }
        if ($h === 'qte') {
            return 'quantite';
        }
        if ($h === 'entreprise' || $h === 'societe') {
            return 'nom_entreprise';
        }
        if ($h === 'tel' || $h === 'telephone') {
            return 'telephone';
        }
        return $h;
    };
    $headers = array_map($normalize, array_map('strval', $headerRow));
    $inserted = 0;
    $skipped = 0;
    $errors = [];
    $maxRows = 1500;
    $pdo->beginTransaction();
    try {
        if ($entity === 'produits') {
            $idxNom = array_search('nom', $headers, true);
            $idxRef = array_search('reference', $headers, true);
            if ($idxNom === false || $idxRef === false) {
                throw new RuntimeException('Colonnes obligatoires : nom, reference (ou ref).');
            }
            $idxQ = array_search('quantite', $headers, true);
            $idxS = array_search('seuil_alert', $headers, true);
            $idxP = array_search('prix_vente', $headers, true);
            $idxEr = array_search('etat_recyclage', $headers, true);
            $stmt = $pdo->prepare(
                'INSERT INTO produit (nom, reference, quantite, seuil_alert, prix_vente, etat_recyclage)
                 VALUES (:nom,:ref,:q,:s,:p,:er)
                 ON DUPLICATE KEY UPDATE nom=VALUES(nom), quantite=VALUES(quantite), seuil_alert=VALUES(seuil_alert), prix_vente=VALUES(prix_vente), etat_recyclage=VALUES(etat_recyclage)'
            );
            $rowNum = 1;
            while (($row = fgetcsv($fh, 0, ',', '"')) !== false) {
                if (++$rowNum > $maxRows + 1) {
                    break;
                }
                if ($row === [null] || $row === [] || implode('', $row) === '') {
                    continue;
                }
                $nom = trim((string)($row[$idxNom] ?? ''));
                $ref = trim((string)($row[$idxRef] ?? ''));
                if ($nom === '' || $ref === '') {
                    $skipped++;
                    continue;
                }
                $q = $idxQ !== false ? (int)($row[$idxQ] ?? 0) : 0;
                $s = $idxS !== false ? (int)($row[$idxS] ?? 5) : 5;
                $p = $idxP !== false ? (float)($row[$idxP] ?? 0) : 0.0;
                $er = 'reutilisable';
                if ($idxEr !== false) {
                    $rawEr = strtolower(trim((string)($row[$idxEr] ?? '')));
                    $rawEr = str_replace([' ', '_', '-'], '', $rawEr);
                    if ($rawEr === 'arecycler' || $rawEr === 'recyclage' || $rawEr === 'recycler') {
                        $er = 'a_recycler';
                    }
                }
                $stmt->execute(['nom' => $nom, 'ref' => $ref, 'q' => $q, 's' => $s, 'p' => $p, 'er' => $er]);
                $inserted++;
            }
        } elseif ($entity === 'clients') {
            $idxNom = array_search('nom', $headers, true);
            if ($idxNom === false) {
                throw new RuntimeException('Colonne obligatoire : nom.');
            }
            $idxPre = array_search('prenom', $headers, true);
            $idxMail = array_search('email', $headers, true);
            $idxTel = array_search('telephone', $headers, true);
            $idxEnt = array_search('entreprise', $headers, true);
            $idxVille = array_search('ville', $headers, true);
            $idxStat = array_search('statut', $headers, true);
            $stmt = $pdo->prepare(
                'INSERT INTO client (nom, prenom, email, telephone, entreprise, ville, statut)
                 VALUES (:nom,:pre,:email,:tel,:ent,:ville,:statut)'
            );
            $rowNum = 1;
            while (($row = fgetcsv($fh, 0, ',', '"')) !== false) {
                if (++$rowNum > $maxRows + 1) {
                    break;
                }
                if ($row === [null] || $row === [] || implode('', $row) === '') {
                    continue;
                }
                $nom = trim((string)($row[$idxNom] ?? ''));
                if ($nom === '') {
                    $skipped++;
                    continue;
                }
                $stmt->execute([
                    'nom' => $nom,
                    'pre' => $idxPre !== false ? trim((string)($row[$idxPre] ?? '')) : '',
                    'email' => $idxMail !== false ? trim((string)($row[$idxMail] ?? '')) : '',
                    'tel' => $idxTel !== false ? trim((string)($row[$idxTel] ?? '')) : '',
                    'ent' => $idxEnt !== false ? trim((string)($row[$idxEnt] ?? '')) : '',
                    'ville' => $idxVille !== false ? trim((string)($row[$idxVille] ?? '')) : '',
                    'statut' => $idxStat !== false ? trim((string)($row[$idxStat] ?? 'actif')) : 'actif',
                ]);
                $inserted++;
            }
        } else {
            $idxNom = array_search('nom_entreprise', $headers, true);
            if ($idxNom === false) {
                $idxNom = array_search('entreprise', $headers, true);
            }
            if ($idxNom === false) {
                throw new RuntimeException('Colonne obligatoire : nom_entreprise (ou entreprise).');
            }
            $idxCn = array_search('contact_nom', $headers, true);
            $idxCp = array_search('contact_prenom', $headers, true);
            $idxMail = array_search('email', $headers, true);
            $idxVille = array_search('ville', $headers, true);
            $idxPays = array_search('pays', $headers, true);
            $idxStat = array_search('statut', $headers, true);
            $stmt = $pdo->prepare(
                'INSERT INTO fournisseur (nom_entreprise, contact_nom, contact_prenom, email, ville, pays, statut)
                 VALUES (:nom,:cn,:cp,:email,:ville,:pays,:statut)'
            );
            $rowNum = 1;
            while (($row = fgetcsv($fh, 0, ',', '"')) !== false) {
                if (++$rowNum > $maxRows + 1) {
                    break;
                }
                if ($row === [null] || $row === [] || implode('', $row) === '') {
                    continue;
                }
                $nom = trim((string)($row[$idxNom] ?? ''));
                if ($nom === '') {
                    $skipped++;
                    continue;
                }
                $stmt->execute([
                    'nom' => $nom,
                    'cn' => $idxCn !== false ? trim((string)($row[$idxCn] ?? '')) : '',
                    'cp' => $idxCp !== false ? trim((string)($row[$idxCp] ?? '')) : '',
                    'email' => $idxMail !== false ? trim((string)($row[$idxMail] ?? '')) : '',
                    'ville' => $idxVille !== false ? trim((string)($row[$idxVille] ?? '')) : '',
                    'pays' => $idxPays !== false ? trim((string)($row[$idxPays] ?? '')) : '',
                    'statut' => $idxStat !== false ? trim((string)($row[$idxStat] ?? 'actif')) : 'actif',
                ]);
                $inserted++;
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        fclose($fh);
        http_response_code(400);
        echo json_encode(['message' => $e->getMessage(), 'inserted' => 0, 'skipped' => 0, 'errors' => $errors]);
        exit;
    }
    fclose($fh);
    echo json_encode([
        'message' => 'Import CSV terminé.',
        'entity' => $entity,
        'inserted' => $inserted,
        'skipped' => $skipped,
        'errors' => $errors,
    ]);
    exit;
}

http_response_code(404);
echo json_encode(['message' => 'Route introuvable.']);
