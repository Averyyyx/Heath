# Architecture

Hearth is a Windows desktop messenger for developers. The application keeps its existing Electron, React, TypeScript, Vite, Node.js, Express, Socket.IO, SQLite, and WebRTC stack.

## Runtime

- **Electron main process** — `src/main/index.js` owns the application lifecycle, native windows, system tray, IPC, deep links, server process, and updater.
- **Preload** — `src/preload/preload.js` exposes the restricted `window.hearthAPI` bridge. The splash window uses `src/preload/splash-preload.js`.
- **Renderer** — `src/renderer/src` contains the React application, feature components, shared client utilities, and CSS layers. The appearance feature is composed from `features/appearance/AppearanceSettings.tsx` and `ThemePalettePicker.tsx`; the former owns the account appearance controls and the latter selects the account palette; `styles/theme-palettes.css` defines light/dark palette tokens, while `lib/theme.ts` applies the stored mode and palette. The dedicated `styles/window-controls.css` layer owns the branded Windows title-bar controls.
- **Embedded server** — `src/server/index.js` starts Express and Socket.IO on `127.0.0.1:4000`. It handles HTTP API requests, account data, message delivery, presence, and call signalling.
- **Workspace creation** — `src/server/services/server-creation.js` validates the template, profile URLs, verification and notification defaults, then creates the owner membership, default roles, text/voice channels, and initial server settings in one SQLite transaction. The renderer wizard lives in `src/renderer/src/features/servers/CreateServerModal.tsx`.
- **Group conversations** — `src/server/routes/conversations.js` validates friend relationships, creates the conversation and participant rows in one SQLite transaction, and broadcasts the new conversation to every participant. The renderer's Friends view provides a multi-select flow.
- **WebRTC** — media is exchanged between call participants. Socket.IO carries signalling; the local server is not a central media relay. The voice UI's `features/voice/useVoicePeerLatency.ts` samples each peer's selected ICE candidate-pair RTT through `RTCPeerConnection.getStats()`; this is an approximate transport RTT, not a server-side ping.
- **Shared code** — `src/shared` contains application identity, brand configuration, and validation shared by the desktop process and server.
- **Server permissions in the renderer** — `src/renderer/src/lib/server-permissions.ts` exposes the permission-bit helpers used to hide server actions the current member cannot perform. `serializeServerEntity` includes the current member's computed permission mask; the server remains the authority for every mutation.
- **Channel categories** — categories are channel records with `type = 'category'`; text and voice channels may reference a category through the additive nullable `channels.category_id` column. Serialized workspace payloads omit channels without the member's `VIEW_CHANNEL` permission, while channel managers retain the full tree. Both renderer sidebars enforce the serialized visibility flags; when a server refresh removes the active channel, the workspace closes it and drops its cached messages. Category collapse state is keyed by server so identical category IDs in different spaces do not share UI state. The access-revocation cleanup is isolated in `src/renderer/src/features/server-channels/useActiveChannelAccess.ts`. Socket.IO channel joins require view permission; permission refreshes remove inaccessible sockets from channel rooms, and message notifications are limited to members who can view the channel. The server validates same-space ownership and `MANAGE_CHANNELS` before assignment. Channel endpoints live in `src/server/routes/server-channels.js`; channel SQL and transactional reorder/delete operations live in `src/server/db/server-channel-queries.js`. The renderer feature uses `useChannelManager.ts`, focused creation/settings components, and `useChannelOverrides.ts`. The settings controls reorder categories and channels only within their visible sibling group; the API accepts a complete, unique channel order and updates positions transactionally. Channel permission overrides are restricted to channel-scoped flags, validate target ownership, and cannot grant permissions the actor does not hold. Conflicting role overrides are aggregated independently of database row order (role allows win over role denies); a member-specific override is applied afterward and takes precedence.
- **Server settings permissions** — profile edits require `MANAGE_SERVER`; channel mutations require `MANAGE_CHANNELS`; role changes require `MANAGE_ROLES`. The renderer hides each settings surface unless the current member has the matching permission. Workspace preferences are rendered by `ServerPreferences.tsx` with state in `useServerPreferences.ts`; updates are restricted to owners/administrators and persisted through `src/server/services/server-settings.js`. `SettingsPanel.tsx` uses request sequencing for server-list/detail loads so stale responses cannot replace a more recently selected workspace. Group conversation management is isolated in `src/server/routes/conversation-groups.js`; database operations live in `src/server/db/conversation-management-queries.js`, and the renderer uses `GroupConversationSettings.tsx` with `useGroupConversationSettings.ts`. Voice session reads and writes are prepared in `src/server/db/server-voice-queries.js`; route handlers validate state transitions without issuing SQL directly. The protected developer account is bootstrapped from `HEARTH_DEVELOPER_EMAIL` at server startup; admin requests re-check `is_developer` against the database, and no public endpoint can grant developer access. `src/server/services/admin-moderation.js` owns global account bans/unbans, blocks protected developer accounts, clears active voice sessions, disconnects active sockets, and writes every action to `admin_audit_log`; the renderer's `components/settings/DeveloperPanel.tsx` exposes those actions only to the protected developer account. `user_bans` and `admin_audit_log` are additive SQLite tables. The developer's complimentary Plus access is controlled by `src/server/services/developer-premium.js` and the persisted `users.developer_premium_enabled` preference; the local seeder respects an explicit opt-out. `src/server/services/developer-credentials.js` rotates the developer password and returns it once to the authenticated developer, while only its bcrypt hash is persisted.
- **Server roles** — role creation, updates, deletion, and member assignment are isolated in `src/server/routes/server-roles.js`. The route module enforces `MANAGE_ROLES`, role-position hierarchy, and prevents non-admins from granting `ADMIN`; serialized roles include a per-member `can_manage` flag so the editor and member-role manager disable or hide roles outside the actor's hierarchy. The editor also prevents granting permission bits the actor does not hold while still allowing removal of existing bits; the server remains authoritative. The renderer editor lives in `src/renderer/src/features/server-settings/RoleEditor.tsx`. Channel administration is separated into `src/server/routes/server-channels.js`, `ChannelManager.tsx`, `useChannelManager.ts`, `ChannelOverrideEditor.tsx`, and `useChannelOverrides.ts`; channel permission overrides enforce role hierarchy and protect the space owner. The channel manager preserves unsaved drafts across server refreshes. Member role assignment is isolated in `MemberRoleManager.tsx`, with feature-local styles.
- **Trusted badges** — `users.is_developer` is a server-managed flag set only by the guarded local developer-account seeder. `sanitizeUser` and message/member serializers derive the developer badge from that flag; `/api/settings/me` ignores client-supplied badge values. Subscription badges are derived from active subscription records.

## Project layout

- `docs` — architecture, development, release, and engineering notes.
- `resources` — Hearth branding, Windows application icons, and installer assets.
- `scripts` — icon generation, public asset preparation, source inventory, E2E, and visual-difference tools.
- `src/main` — Electron desktop lifecycle and supporting modules.
- `src/preload` — isolated bridges between Electron and the renderer.
- `src/server` — embedded HTTP and real-time server. Its route groups live in `routes/`; access control, serializers, room helpers, message creation, and account seeding live in `services/`; database and socket handlers remain separate.
- `src/renderer` — the Vite and React client, with its own package and lock file.
- `src/shared` — values and validation used by the desktop and server.
- `tests` — integration and cross-module tests.

The root package remains the desktop/server dependency root so Electron Builder and native modules use one root `node_modules`. The renderer has a separate package and lock file because Vite builds it independently. npm workspaces are not used.

## Data

The desktop profile is stored under `%APPDATA%\\Hearth`. The database is `%APPDATA%\\Hearth\\data\\hearth.db`; uploaded files and temporary data are kept under the same `data` directory. Desktop secrets are stored in `%APPDATA%\\Hearth\\secrets.json`, and application logs are kept in the profile's `logs` directory.

On the first launch after the rename, the app copies the previous profile into the Hearth profile before starting the server. It retains settings, Local Storage, Session Storage, cookies, secrets, the SQLite database, and uploaded files. Only Chromium cache directories are excluded. The copied database and developer account are updated, old HTTP sessions are cleared, and the original profile is preserved as a rollback copy.

## Updates

The desktop updater checks GitHub Releases, downloads the Windows setup executable and its SHA-256 checksum, verifies the installer, then starts the Windows installer quietly. The installer identifier remains stable so an update can replace an existing installation.

## Boundaries and limitations

Each desktop installation runs its own local server and stores its own SQLite database. There is no shared central Hearth server. Group calls currently use a peer-to-peer mesh and are intended for a small group of participants.

## Where to put code

The full table and the size limits are in [engineering-rules.md](engineering-rules.md). In short:

- A user-visible function gets its own folder in the interface: component, hook, and styles next to each other. The categorized server channel tree lives in `src/renderer/src/features/server-channels/ServerChannelTree.tsx`; workspace persistence keys and mention counting live in `src/renderer/src/lib/workspace-state.ts`, which also prunes tabs and pins when channel visibility is revoked.
- Shared building blocks (buttons, inputs, dialogs) live in `components/ui`; request helpers, sockets, and WebRTC live in `lib`; types live in `types`.
- A new server endpoint goes into a module in `src/server/routes`; logic shared by several routes goes into `src/server/services`.
- Electron work goes into a module of `src/main`, never into the entry file.
- Do not add code to a file that is over its limit. Split it first. `npm run check:structure` enforces this.
