# Development

## Requirements

- Node.js 22 and npm
- Git
- Windows 10/11 for packaging the desktop installer (the server and the interface also run on other systems)

## Install

From the repository root:

```sh
npm ci
npm ci --prefix src/renderer
```

## Run

Build the interface once, then start the desktop app:

```sh
npm run build:app
npm start
```

When running the unpackaged desktop app from source, Hearth creates the local
developer account on first launch. The password is generated once and stored
only in the current Windows user profile, outside the repository. To display
the credentials in PowerShell, run:

```powershell
npm run dev:credentials
```

The local account uses `dev@hearth.private` by default. It is not created in
packaged builds or hosted production deployments. Do not copy the local
credentials into source control or share them.

Server only (HTTP and Socket.IO, no Electron window):

```sh
npm run dev
```

Outside the desktop app the server needs `SESSION_SECRET` and `JWT_SECRET` in the environment when `NODE_ENV=production`, and uses Redis for sessions unless `USE_MEMORY_SESSION=true` is set. See `.env.example` for all options.

Interface development with hot reload:

```sh
npm run dev:client
```

## Checks

```sh
npm test                 # syntax checks and the Node test suite
npm run check:structure  # file size limits, see docs/engineering-rules.md
npm run check:brand      # no legacy product name in source
(cd src/renderer && npx tsc --noEmit)
npm run build:app
```

## End-to-end tests and screenshots

`scripts/e2e-ui.js` drives real browser windows with Playwright: two accounts in a direct call, a three-person call, voice channels, settings pages in both themes, the account dock, and the incoming-call window. It also opens the themed device dropdown and checks that visible UI elements and the document do not overflow the viewport on settings and workspace screens. Run the same check with `npm run check:ui-overflow`. It needs a running server with an empty or disposable database and `@playwright/test` installed:

```sh
HEARTH_E2E_URL=http://127.0.0.1:4000 DB_PATH=<path to that server's database> node scripts/e2e-ui.js
```

Screenshots go to `artifacts/e2e-ui` (override with `HEARTH_E2E_SCREENSHOT_DIR`). `npm run visual-diff` compares the current screenshots with the stored baseline and writes differences to `artifacts/diff`. `node scripts/inventory.js` lists routes, socket events, IPC channels, and database columns so accidental API changes show up in review.

## Continuous integration

`.github/workflows/ci.yml` runs the inventory comparison, tests, the structure check, the TypeScript check, the application build, installer packaging with packaged-file checks, the end-to-end run with randomly generated credentials, and the visual comparison.

## Common problems

- `NODE_MODULE_VERSION` mismatch from `better-sqlite3`: the native module was built for another runtime. Run `npm ci` again; `postinstall` rebuilds it for Electron. To run plain Node tests afterwards, run `npm rebuild better-sqlite3`.
- Blank window or stale interface: run `npm run build:app` again, the server serves the files from `public/`.
- Server exits with "SESSION_SECRET is required": set both secrets, or set `NODE_ENV=development` for local work.
