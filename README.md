# Hearth

Desktop messenger for developers.

[Русский](README.ru.md)

## Status

Alpha. Windows 10/11 (x64). Features and data formats may change between versions.

## Features

- Accounts with email and password sign-in, two-factor authentication, and optional GitHub sign-in (requires server configuration)
- Friends and direct messages
- Replies, reactions, pinned messages, message editing, delivery and read states, code blocks
- Spaces with text and voice channels, roles, and permissions
- One-to-one and group voice and video calls, screen sharing
- Browser-style workspace tabs and a command palette (Ctrl+K)
- Light and dark themes
- Automatic updates with SHA-256 verification of the installer

## Current limitations

- The default standalone desktop build uses local data. Shared accounts across browser and desktop require a hosted server and an Electron build configured with `VITE_API_BASE`; see the hosting guide below.
- The included hosted deployment is a single-instance SQLite transition, not high availability or horizontal scaling.
- Windows only.

## Installation

Download the latest `Hearth-<version>-Setup.exe` from the Releases page and run it. The app updates itself afterwards.

## Hosting a shared server

For a single persistent Linux server with HTTPS and a browser client, see [the deployment guide](docs/deployment.md). On a host with Docker Engine, DNS records, TCP 80/443 and 3478, UDP 3478 and 49160–49200 open, run `bash deploy.sh`. TURN needs its own DNS-only hostname, and ClamAV needs about 4 GB of available RAM. To connect an Electron build to that server, run `powershell -ExecutionPolicy Bypass -File scripts/build-hosted-desktop.ps1 -ServerOrigin https://<your-domain>` on Windows. Do not scale this SQLite deployment to multiple API containers.

## Running from source

Requirements: Node.js 22, npm, Git, Windows 10/11.

    npm ci
    npm ci --prefix src/renderer
    npm run build:app
    npm start

`npm run dev` starts the server only.

## Tests

    npm test
    npm run check:structure
    npm run check:brand

End-to-end tests are described in [docs/development.md](docs/development.md).

## Project structure

    src/main       Electron main process
    src/preload    bridge between Electron and the interface
    src/server     local HTTP and real-time server
    src/renderer   React interface (Vite)
    src/shared     code shared by the desktop process and the server
    tests          cross-module tests
    scripts        build, icon, and check tools
    resources      brand assets and application icons
    docs           architecture, development, and release notes

## Documentation

[Architecture](docs/architecture.md) · [Development](docs/development.md) · [Releasing](docs/releasing.md) · [Engineering rules](docs/engineering-rules.md) · [Security policy](SECURITY.md) · [Changelog](CHANGELOG.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

ISC. See [LICENSE](LICENSE).
