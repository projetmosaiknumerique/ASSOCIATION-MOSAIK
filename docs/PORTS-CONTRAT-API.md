# Contrat — ports par service (SENEB Gestion stock)

Document de référence pour l'exposition reseau. **A mettre à jour** si vous changez de ports (WAMP, Docker, reverse proxy, TLS, base distante).

| Service / couche | Rôle | Protocole | Port(s) typique(s) | Remarques |
|------------------|------|-----------|-------------------|-----------|
| **Client web (navigateur)** | Acces a l'interface admin | HTTP / HTTPS | **80** (WAMP) ou **8090** (Docker) · **443** (HTTPS) | Le port depend du mode de deploiement. |
| **Serveur web + PHP (WAMP)** | Hebergement pages + routeur API (`index.php`) | HTTP / HTTPS | **80** (habituel) | Monolithe: pas de port API separé, meme origine que l'UI. |
| **Serveur web + PHP (Docker `seneb-app`)** | Hebergement pages + routeur API en conteneur | HTTP | **8090** (hote) -> **80** (conteneur) | Port hote choisi pour eviter les conflits avec WAMP. |
| **SGBD MySQL / MariaDB (WAMP)** | Persistance des donnees (`seneb`, etc.) | TCP | **3306** (defaut) | Compatible installation locale existante. |
| **SGBD MariaDB (Docker `seneb-db`)** | Persistance des donnees en conteneur | TCP | **3310** (hote) -> **3306** (conteneur) | Port hote choisi pour eviter les conflits avec MySQL WAMP. |
| **Ressources externes (CDN)** | Librairies front (ex. Chart.js) | HTTPS | **443** | Trafic sortant du navigateur vers Internet. |

## Variables de configuration DB (application)

Valeurs lues par `backend/config.php` :
- `DB_HOST`
- `DB_PORT`
- `DB_NAME`
- `DB_USER`
- `DB_PASS`
- `DB_CHARSET`

Comportement :
- si variable presente, l'application l'utilise ;
- sinon, fallback sur la configuration locale WAMP (`127.0.0.1:3306`, base `seneb`, user `root`).

## Hors perimetre "port"

- **Session PHP** : cookie HTTP, pas de port dedie.
- **Fichiers statiques** : servis par le meme hote que l'application.

---

*Derniere revision : 2026-04-27 (ajout mode Docker sans conflit WAMP).*
