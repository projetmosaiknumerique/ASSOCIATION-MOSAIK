<?php
declare(strict_types=1);

use Seneb\Database;

require_once __DIR__ . '/../vendor/autoload.php';
require_once __DIR__ . '/../src/Database.php';

session_start();
if (!isset($_SESSION['admin_id'])) {
    http_response_code(401);
    header('Content-Type: text/plain; charset=UTF-8');
    echo 'Connexion requise.';
    exit;
}

$config = require __DIR__ . '/../config.php';
$pdo = Database::connection($config);

$stats = [
    'produits' => (int) $pdo->query('SELECT COUNT(*) FROM produit')->fetchColumn(),
    'faibleStock' => (int) $pdo->query('SELECT COUNT(*) FROM alerte_stock')->fetchColumn(),
    'mouvements' => (int) $pdo->query('SELECT COUNT(*) FROM mouvement_stock')->fetchColumn(),
    'clients' => (int) $pdo->query('SELECT COUNT(*) FROM client')->fetchColumn(),
    'fournisseurs' => (int) $pdo->query('SELECT COUNT(*) FROM fournisseur')->fetchColumn(),
    'commandes' => (int) $pdo->query('SELECT COUNT(*) FROM commande')->fetchColumn(),
];

$stockParStatut = $pdo->query(
    "SELECT
        SUM(CASE WHEN quantite > seuil_alert + 5 THEN 1 ELSE 0 END) AS disponible,
        SUM(CASE WHEN quantite > seuil_alert AND quantite <= seuil_alert + 5 THEN 1 ELSE 0 END) AS faible,
        SUM(CASE WHEN quantite <= seuil_alert THEN 1 ELSE 0 END) AS rupture
     FROM produit"
)->fetch(\PDO::FETCH_ASSOC) ?: ['disponible' => 0, 'faible' => 0, 'rupture' => 0];

$alertes = $pdo->query(
    'SELECT nom, reference, quantite, seuil_alert FROM produit WHERE quantite <= seuil_alert ORDER BY quantite ASC LIMIT 12'
)->fetchAll(\PDO::FETCH_ASSOC);

$produitsRecents = $pdo->query(
    'SELECT nom, reference, quantite, seuil_alert, prix_vente FROM produit ORDER BY id_produits DESC LIMIT 10'
)->fetchAll(\PDO::FETCH_ASSOC);

$clientsRecents = $pdo->query(
    'SELECT ID_client, nom, prenom, email, ville, statut FROM client ORDER BY ID_client DESC LIMIT 10'
)->fetchAll(\PDO::FETCH_ASSOC);

$fournisseursRecents = $pdo->query(
    'SELECT id_fournisseur, nom_entreprise, email, ville, pays, statut FROM fournisseur ORDER BY id_fournisseur DESC LIMIT 10'
)->fetchAll(\PDO::FETCH_ASSOC);

$topSorties = $pdo->query(
    "SELECT p.nom, SUM(m.quantite) AS total_sorties
     FROM mouvement_stock m
     INNER JOIN produit p ON p.id_produits = m.id_produits
     WHERE m.type = 'sortie'
     GROUP BY p.id_produits, p.nom
     ORDER BY total_sorties DESC
     LIMIT 6"
)->fetchAll(\PDO::FETCH_ASSOC);

$date = date('d/m/Y H:i');
$user = htmlspecialchars((string) ($_SESSION['admin_username'] ?? 'admin'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

function h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function tableHtml(string $title, array $headers, array $rows): string
{
    $th = implode('', array_map(static fn(string $x): string => '<th>' . h($x) . '</th>', $headers));
    $body = '';
    foreach ($rows as $row) {
        $body .= '<tr>';
        foreach ($row as $cell) {
            $body .= '<td>' . h((string) $cell) . '</td>';
        }
        $body .= '</tr>';
    }
    if ($body === '') {
        $body = '<tr><td colspan="' . count($headers) . '"><em>Aucune ligne</em></td></tr>';
    }

    return '<h3>' . h($title) . '</h3><table border="1" cellpadding="4" cellspacing="0"><thead><tr>' . $th . '</tr></thead><tbody>' . $body . '</tbody></table>';
}

$rowsStats = [
    ['Indicateur', 'Valeur'],
    ['Produits (références)', (string) $stats['produits']],
    ['Alertes stock (vue)', (string) $stats['faibleStock']],
    ['Mouvements stock', (string) $stats['mouvements']],
    ['Clients', (string) $stats['clients']],
    ['Fournisseurs', (string) $stats['fournisseurs']],
    ['Commandes', (string) $stats['commandes']],
    ['Stock « disponible » (estimation)', (string) ($stockParStatut['disponible'] ?? 0)],
    ['Stock « faible »', (string) ($stockParStatut['faible'] ?? 0)],
    ['Stock « rupture / alerte »', (string) ($stockParStatut['rupture'] ?? 0)],
];

$rowsAlertes = array_map(static function (array $r): array {
    return [$r['nom'] ?? '', $r['reference'] ?? '', (string) ($r['quantite'] ?? ''), (string) ($r['seuil_alert'] ?? '')];
}, $alertes);
$headersAlertes = ['Produit', 'Référence', 'Qté', 'Seuil'];

$rowsProd = array_map(static function (array $r): array {
    return [
        $r['nom'] ?? '',
        $r['reference'] ?? '',
        (string) ($r['quantite'] ?? ''),
        (string) ($r['seuil_alert'] ?? ''),
        (string) ($r['prix_vente'] ?? ''),
    ];
}, $produitsRecents);
$headersProd = ['Nom', 'Réf.', 'Qté', 'Seuil', 'Prix vente'];

$rowsCli = array_map(static function (array $r): array {
    return [
        (string) ($r['ID_client'] ?? ''),
        trim(($r['nom'] ?? '') . ' ' . ($r['prenom'] ?? '')),
        $r['email'] ?? '',
        $r['ville'] ?? '',
        $r['statut'] ?? '',
    ];
}, $clientsRecents);
$headersCli = ['ID', 'Nom', 'Email', 'Ville', 'Statut'];

$rowsFour = array_map(static function (array $r): array {
    return [
        (string) ($r['id_fournisseur'] ?? ''),
        $r['nom_entreprise'] ?? '',
        $r['email'] ?? '',
        $r['ville'] ?? '',
        $r['pays'] ?? '',
        $r['statut'] ?? '',
    ];
}, $fournisseursRecents);
$headersFour = ['ID', 'Entreprise', 'Email', 'Ville', 'Pays', 'Statut'];

$rowsTop = array_map(static function (array $r): array {
    return [$r['nom'] ?? '', (string) ($r['total_sorties'] ?? '')];
}, $topSorties);
$headersTop = ['Produit', 'Total sorties'];

$htmlIntro = <<<HTML
<style>
  h1 { font-size: 15px; color: #0f172a; }
  h2 { font-size: 12px; color: #0b9fd8; margin-top: 10px; }
  h3 { font-size: 10px; margin-top: 8px; color: #334155; }
  p.meta { font-size: 8px; color: #64748b; }
  table { font-size: 7px; border-collapse: collapse; width: 100%; margin-bottom: 8px; }
  th { background: #f1f5f9; font-weight: bold; }
  th, td { border: 1px solid #cbd5e1; padding: 3px 4px; }
</style>
<h1>Résumé des données clés — SENEB Gestion stock</h1>
<p class="meta">Généré le <strong>{$date}</strong> · Utilisateur : <strong>{$user}</strong> · Document interne.</p>
HTML;

$html = $htmlIntro;
$html .= '<h2>1. Synthèse chiffrée</h2>';
$html .= tableHtml('Compteurs principaux', $rowsStats[0], array_slice($rowsStats, 1));

$html .= '<h2>2. Produits sous seuil (priorité)</h2>';
$html .= tableHtml('Alertes', $headersAlertes, $rowsAlertes);

$html .= '<h2>3. Derniers produits enregistrés</h2>';
$html .= tableHtml('Échantillon', $headersProd, $rowsProd);

$html .= '<h2>4. Derniers clients</h2>';
$html .= tableHtml('Échantillon', $headersCli, $rowsCli);

$html .= '<h2>5. Derniers fournisseurs</h2>';
$html .= tableHtml('Échantillon', $headersFour, $rowsFour);

$html .= '<h2>6. Top sorties (mouvements)</h2>';
$html .= tableHtml('Classement', $headersTop, $rowsTop);

$pdf = new TCPDF('P', 'mm', 'A4', true, 'UTF-8', false);
$pdf->SetCreator('SENEB');
$pdf->SetTitle('Resume donnees SENEB');
$pdf->setPrintHeader(false);
$pdf->setPrintFooter(false);
$pdf->SetMargins(12, 12, 12);
$pdf->SetAutoPageBreak(true, 12);
$pdf->AddPage();
$pdf->SetFont('dejavusans', '', 8);
$pdf->writeHTML($html, true, false, true, false, '');

$filename = 'resume-donnees-seneb-' . date('Y-m-d') . '.pdf';
$pdf->Output($filename, 'D');
