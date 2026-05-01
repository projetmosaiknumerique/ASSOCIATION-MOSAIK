<?php
declare(strict_types=1);

use Seneb\Database;

require_once __DIR__ . '/../src/Database.php';
$config = require __DIR__ . '/../config.php';
$pdo = Database::connection($config);

$username = 'admin';
$password = 'root';
$hash = password_hash($password, PASSWORD_DEFAULT);

$stmt = $pdo->prepare(
    'INSERT INTO admin (username, password_hash) VALUES (:username, :password_hash)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)'
);
$stmt->execute([
    'username' => $username,
    'password_hash' => $hash,
]);

echo "Admin initialise: admin / root\n";
