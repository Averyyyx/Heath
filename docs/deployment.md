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
