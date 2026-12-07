# Hosted deployment and cloud-readiness

## Goal

Hearth must be usable from the browser and the Electron desktop client against one shared online service. No user's desktop computer may host the authoritative API, database, sessions, uploads, or realtime coordination. Closing or disconnecting a client must not stop the service.

The browser client and API should be served from one HTTPS origin where possible. The Electron client should use the configured hosted API origin in production, while retaining its embedded local server for offline/local development only.

## Current implementation boundary

The repository already has a standalone Node/Express/Socket.IO server mode:
- Electron starts an embedded server bound to loopback and stores its local profile under Electron userData.
- A non-Electron server binds to 0.0.0.0 by default and serves the web build from `public/`.
- The renderer derives the API origin from the page origin, so a browser deployment can use same-origin API and Socket.IO endpoints.
- Hosted sessions use Redis; desktop/local sessions use the SQLite session store.

This is not yet a horizontally scalable cloud deployment. The following state is still tied to one server instance or its filesystem:
- Core application data is stored in a SQLite database file.
- Attachments and avatars are written to local directories; database records retain local paths.
- Rate-limit counters and several realtime coordination maps are process-local.
- Socket.IO does not yet have a shared Redis adapter/backplane, so events emitted by one app instance are not guaranteed to reach sockets connected to another.
- Voice uses peer-to-peer WebRTC mesh; production needs configured STUN/TURN infrastructure so calls work across restrictive NATs and firewalls.
- The current desktop updater and embedded server lifecycle are client-installation concerns and must not be used as the hosted service supervisor.

## Required production topology

1. **Public edge:** HTTPS reverse proxy/load balancer, websocket upgrade support, request-size limits, and health-check routing.
2. **Web/API service:** the Node server serves the browser build and exposes REST + Socket.IO on the same origin. Configuration and secrets come from the deployment environment or secret manager.
3. **Relational database:** migrate application data from SQLite to managed PostgreSQL before running multiple API instances. Apply versioned migrations and automated backups; do not put a production database on an ephemeral container filesystem.
4. **Shared session and realtime layer:** managed Redis for sessions, distributed rate limiting, Socket.IO pub/sub adapter, and any cross-instance presence/voice coordination that must be shared. Process memory may be used only as a disposable cache.
5. **Object storage:** S3-compatible private bucket for avatars and message attachments. Store object keys, not host-local absolute paths; use short-lived authorized download URLs or authenticated streaming.
6. **Voice connectivity:** configure STUN and TURN (preferably authenticated, short-lived TURN credentials), monitor relay availability, and retain server-side call authorization.
7. **Operations:** readiness/liveness checks, structured logs, metrics, error monitoring, backups with restore drills, and graceful shutdown/deployment draining.

## Safe rollout sequence

- **Stage 1 — hosted single-instance foundation:** make production configuration fail fast, expose liveness/readiness checks, deploy one server instance with persistent storage and managed Redis, and verify browser + Electron clients use the same HTTPS service. This removes dependence on a user's PC but is not yet high availability.
- **Stage 2 — durable shared data:** introduce PostgreSQL migrations and move uploads/avatars to object storage. Verify migration/import of existing SQLite data and attachment references before switching production traffic.
- **Stage 3 — multi-instance realtime:** add the Socket.IO Redis adapter, shared rate limiting and cross-instance presence/voice state; test reconnects and event delivery with clients connected to different instances.
- **Stage 4 — production voice and resilience:** configure TURN, backup/restore drills, load tests, rolling deploys, and failure/recovery tests. Only then enable multiple API instances and call the service highly available.

## Single-host Docker deployment

The repository includes a concrete Stage 1 deployment path:
1. Point a DNS A/AAAA record for the Hearth hostname at the Linux server and allow inbound TCP 80/443 (plus UDP 443 for HTTP/3). The deploy script creates a default TURN hostname `turn.<hearth-domain>`; add a separate DNS-only A record for it pointing directly to the server's public IPv4 address (do not put TURN behind a web CDN proxy). Open TCP/UDP 3478 and UDP 49160–49200 for TURN relay traffic.
2. Install Docker Engine and the Compose plugin, clone this branch, and run `bash deploy.sh`.
3. On first run, the script asks for the HTTPS application hostname, ACME contact email, a separate DNS-only TURN hostname (default `turn.<hearth-domain>`), and the host's public IPv4 address. Point both DNS records at the host; do not proxy the TURN hostname through a web CDN. It generates unique session/JWT/Redis/TURN secrets into a mode-restricted `.env`, validates Compose, builds the browser bundle and runtime image, then starts Hearth, Redis, ClamAV, coturn, and Caddy.
4. Caddy obtains and renews the HTTPS certificate. The browser app is available at the hostname; `/readyz` reports database and Redis readiness.
5. Open TCP 3478, UDP 3478, and UDP 49160–49200 for TURN. The authenticated ICE configuration endpoint issues per-user HMAC credentials that expire after one hour. The included coturn service uses the same `TURN_SHARED_SECRET`; the secret is never sent to clients.
6. Back up with `bash scripts/backup-server.sh` (or `npm run backup:server`) and copy the archive off-host. Keep `.env` outside Git and protect it as a secret.

This is deliberately a **single application instance** using a persistent SQLite database and Redis-backed sessions. It moves the authoritative service and data off the user's PC, so closing the desktop client does not stop Hearth. It is not high availability: do not run multiple Hearth containers against this SQLite volume. The included Docker image is a browser/server image; Electron clients must be built separately with `VITE_API_BASE=https://<your-domain>` to use this hosted service. The Compose stack now includes coturn with UDP/TCP TURN relay and one-hour per-user credentials. It does not yet configure TURN-over-TLS on port 5349; networks that block UDP and non-TLS TCP may still require a separately TLS-enabled TURN endpoint.

For Electron builds that use the hosted API, run `powershell -ExecutionPolicy Bypass -File scripts/build-hosted-desktop.ps1 -ServerOrigin https://<your-domain>` from Windows. The script validates the HTTPS origin and builds the installer with `VITE_API_BASE` set. The deployment CORS allowlist includes the packaged desktop shell's loopback origin (`http://127.0.0.1:4000`); do not broaden it to arbitrary origins. The desktop client still serves its UI locally, but authentication, messages, uploads, and realtime traffic are directed to the hosted service by the build-time API base.

The Compose stack also runs ClamAV and waits for its health check before starting Hearth. The first virus-definition download can delay initial startup. In hosted production, uploads fail with HTTP 503 rather than bypassing scanning if ClamAV is unavailable. Plan for a server with around 4 GB of available RAM for ClamAV; its signature database is memory-intensive. The scanner port is internal to the Compose network and is not published to the public host.

The deployment script does not create DNS records, open firewall ports, buy a domain, provision a server, or deploy automatically from GitHub. Those are infrastructure-owner actions.

## Backups

Run `bash scripts/backup-server.sh` on the host (or `npm run backup:server`). It uses SQLite's online backup API and archives the database together with `uploads/` and `avatars/`; it does not copy a live SQLite file directly. Local archives are written under `backups/` with mode-restricted permissions and a 14-day local retention policy. Copy the archives and `.env` to encrypted off-host storage; a backup left only on the same VPS does not protect against disk or host loss. Practice restoring the archive to a separate test volume before relying on it.

## Production environment

At minimum, hosted production requires:
- `NODE_ENV=production`
- `HOST=0.0.0.0`
- `PORT` supplied by the platform
- absolute `DATA_DIR` and `DB_PATH` on a persistent volume during the SQLite transition
- `REDIS_URL` for the shared session store
- HTTPS `CLIENT_ORIGIN`, `REQUIRE_HTTPS=true`, and an accurate `TRUST_PROXY`
- strong, unique `SESSION_SECRET` and `JWT_SECRET`
- optional GitHub OAuth credentials and callback URL if that login method is enabled

**Important:** the persistent SQLite volume is a transitional single-instance arrangement only. Do not scale this configuration to multiple API instances. PostgreSQL, object storage, and a Socket.IO backplane are prerequisites for horizontal scaling. No hosting provider, domain, production credentials, or live deployment is configured by this repository change.
